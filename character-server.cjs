'use strict';

const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const {randomUUID,createHash} = require('node:crypto');

const {spawnSync} = require('node:child_process');
const port = Number(process.env.WORKBENCH_PORT || 8767);
const host = `127.0.0.1:${port}`;
const tasks = path.resolve(process.env.WORKBENCH_JOBS || path.join(__dirname,'character-jobs'));
const reference = '通用纸娃娃-Q版男性底模参考.png';
const styleReference=path.resolve(process.env.WORKBENCH_STYLE_REFERENCE || path.join(__dirname,reference));
const samples = path.join(__dirname,'examples','characters');
const assets = new Set(['batch-workflow.html','batch-workflow.js','character-workflow.css','party.css','party-theme.css','party-menu.png','绯川-Q版像素立绘.png',reference]);
assets.add('grass-preview.png');
for(const file of ['games.html','games.js','games.css']) assets.add(file);

const resultNames = ['sheet.png','front.png','left.png','back.png'];
const eightNames = ['front','front_left','left','back_left','back','back_right','right','front_right'].map(name=>name+'.png');

const validPortrait = data => data.length>=24 && data.length<=10*1024*1024 && data.subarray(0,8).toString('hex')==='89504e470d0a1a0a' && data.toString('ascii',12,16)==='IHDR' && [data.readUInt32BE(16),data.readUInt32BE(20)].every(size=>size>0 && size<=4096);
const send = (response,status,value) => response.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}).end(JSON.stringify(value));

function stateSpec(directory,id) {
  return {taskId:id+'-states-v1',referenceVersion:id,source:path.join(directory,'reference.png'),manifest:path.join(directory,'states-result.json'),outputs:Object.fromEntries(['idle','win','lose'].map(clip=>[clip,path.join(directory,clip+'-atlas.png')]))};
}

const stateClips=['idle','win','lose'];
const fingerprint=bytes=>createHash('sha256').update(bytes).digest('hex');
const validationCache=new Map();
function decodedPng(bytes,cell=0) {
  if(!bytes || !validPortrait(bytes)) return false;
  const key=cell+':'+fingerprint(bytes);
  if(!validationCache.has(key)) {
    const check=spawnSync('python',[path.join(__dirname,'validate-workbench-png.py'),String(cell)],{input:bytes,timeout:10000,windowsHide:true});
    if(check.error || check.status===2) throw Error('Python 或 Pillow 不可用，无法验证 PNG。');
    if(validationCache.size>=128) validationCache.delete(validationCache.keys().next().value);
    validationCache.set(key,check.status===0);
  }
  return validationCache.get(key);
}

async function resolveStates(spec) {
  const manifest=await fs.readFile(spec.manifest,'utf8').then(JSON.parse).catch(()=>null);
  const automatic=manifest?.taskId===spec.taskId && manifest.referenceVersion===spec.referenceVersion;
  return Object.fromEntries((await Promise.all(stateClips.map(async clip=>{
    for(const manual of [true,false]) {
      if(!manual && !automatic) continue;
      const file=manual?path.join(path.dirname(spec.manifest),clip+'-manual.png'):spec.outputs[clip];
      const bytes=await fs.readFile(file).catch(()=>null);
      if(!bytes || !validPortrait(bytes) || bytes.readUInt32BE(16)!==(manual?2304:1536) || bytes.readUInt32BE(20)!==192 || !decodedPng(bytes,192)) continue;
      return [clip,{file,bytes,version:fingerprint(bytes),frameCount:manual?12:8}];
    }
    return null;
  }))).filter(Boolean));
}

async function result(directory,id,names) {
  try {
    const manifest = JSON.parse(await fs.readFile(path.join(directory,'result.json'),'utf8'));
    if(manifest.taskId!==id || manifest.referenceVersion!==id) return false;
    let dimensions;
    for(const name of names) {
      const handle = await fs.open(path.join(directory,name),'r');
      try {
        const header=Buffer.alloc(24);
        const {bytesRead}=await handle.read(header);
        if(bytesRead!==24 || header.subarray(0,8).toString('hex')!=='89504e470d0a1a0a' || header.toString('ascii',12,16)!=='IHDR' || !header.readUInt32BE(16) || !header.readUInt32BE(20)) return false;
        const size=header.subarray(16,24).toString('hex');
        if(names===eightNames && dimensions && dimensions!==size) return false;
        dimensions=size;
      } finally { await handle.close(); }
    }
    return true;
  } catch { return false; }
}

const resourceNames=['portrait','walk','run','idle','win','lose',...eightNames.map(name=>name.slice(0,-4)).map(name=>'view-'+name)];

async function publishCharacter(directory,profile,stateSources={}) {
  const revision=randomUUID();
  const folder=path.join(directory,'published',revision);
  await fs.mkdir(folder,{recursive:true});
  const temporary=path.join(directory,'character-'+revision+'.tmp');
  try {
    const resources={views:{},motion:{},states:{}};
    for(const key of resourceNames) {
      const view=key.startsWith('view-');
      const motion=['walk','run'].includes(key);
      const source=key==='portrait'?'reference.png':view?key.slice(5)+'.png':motion
        ?path.join('model-render',profile.modelVersion,key+'-atlas.png')
        :stateSources[key] || profile.stateFiles?.[key] || key+'-atlas.png';
      const bytes=await fs.readFile(path.join(directory,source)).catch(error=>{if(error.code==='ENOENT')return null;throw error;});
      if(!bytes || !validPortrait(bytes)) continue;
      if(Object.keys(stateSources).length && !decodedPng(bytes, motion || (!view && key!=='portrait') ? 192 : 0)) throw Error('PNG validation failed: '+key);
      if(profile.statePlayback?.[key]?.version && profile.statePlayback[key].version!==fingerprint(bytes)) throw Error('状态图集已更新，请重新确认设置。');
      const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);
      const entry={url:'/api/characters/'+profile.id+'/'+revision+'/'+key+'.png',width,height};
      if(key==='portrait') resources.portrait=entry;
      else if(view) resources.views[key.slice(5)]=entry;
      else if(motion) {
        if(width!==3072 || height!==1536) continue;
        resources.motion[key]={...entry,frameSize:192,frameCount:16,directions:eightNames.map(name=>name.slice(0,-4)),durationMs:key==='walk'?1167:625};
      } else {
        if(![1536,2304].includes(width) || height!==192) continue;
        const frameCount=width/192;
        const settings=profile.statePlayback?.[key];
        resources.states[key]={...entry,frameSize:192,frameCount,version:fingerprint(bytes),first:settings?.first??1,last:settings?.last??frameCount,fps:settings?.fps??8,mode:key==='idle'?'pingpong':'once'};
      }
      await fs.writeFile(path.join(folder,key+'.png'),bytes);
    }
    if(Object.keys(stateSources).length && (!resources.portrait || Object.keys(resources.motion).length!==2 || Object.keys(resources.states).length!==3 || Object.keys(resources.views).length!==8)) throw Error('发布资源不完整');
    const published={...profile,schemaVersion:1,revision,resources};
    await fs.writeFile(temporary,JSON.stringify(published,null,2));
    if(Object.keys(stateSources).length) {
      const active=JSON.parse(await fs.readFile(path.join(directory,'model-render','active.json'),'utf8'));
      if(active.taskId!==profile.taskId) throw Error('渲染版本已更新，请刷新后保存。');
    }
    await fs.rename(temporary,path.join(directory,'character.json'));
    return published;
  } catch(error) {
    await fs.rm(temporary,{force:true}).catch(()=>{});
    await Promise.all(resourceNames.map(key=>fs.unlink(path.join(folder,key+'.png')).catch(()=>{})));
    await fs.rmdir(folder).catch(()=>{});
    throw error;
  }
}

async function readPublished(root,id,relative) {
  return fs.readFile(path.join(root,id,relative)).catch(error=>{
    if(error.code==='ENOENT') return null;
    throw error;
  });
}

async function listPublishedCharacters() {
  const profiles=new Map();
  for(const root of [tasks,samples]) {
    const entries=await fs.readdir(root,{withFileTypes:true}).catch(error=>{
      if(error.code==='ENOENT') return [];
      throw error;
    });
    for(const entry of entries) {
      if(!entry.isDirectory() || !/^[a-f0-9-]{36}$/.test(entry.name) || profiles.has(entry.name)) continue;
      const bytes=await readPublished(root,entry.name,'character.json');
      if(!bytes) continue;
      try {
        const profile=JSON.parse(bytes);
        if(profile.id===entry.name && profile.resources?.portrait && profile.resources?.motion?.walk)
          profiles.set(entry.name,profile);
      } catch {}
    }
  }
  return [...profiles.values()];
}

const server=http.createServer(async (request,response)=>{
  try {
    if(request.headers.host!==host || (request.headers.origin && request.headers.origin!==`http://${host}`)) return send(response,403,{error:'仅允许本机页面访问。'});
    const pathname=decodeURIComponent(new URL(request.url,`http://${host}`).pathname);
    if(pathname==='/api/characters' && request.method==='GET')
      return send(response,200,{characters:await listPublishedCharacters()});
    if(pathname==='/garden-cover.png' && request.method==='GET') {
      const image=await fs.readFile(path.join(__dirname,'unity-party','Assets','Party','Resources','Sort','GardenPortrait.png'));
      return response.writeHead(200,{'Content-Type':'image/png'}).end(image);
    }
    if(pathname==='/party.html' && request.method==='GET')
      return response.writeHead(302,{'Location':'/games.html'}).end();
    const publicRoute=pathname.match(/^\/api\/characters\/([a-f0-9-]{36})(?:\/([a-f0-9-]{36})\/([a-z_-]+)\.png)?$/);
    if(publicRoute && request.method==='GET') {
      const [,id,revision,key]=publicRoute;
      if(!revision || resourceNames.includes(key)) {
        const relative=revision?path.join('published',revision,key+'.png'):'character.json';
        const bytes=await readPublished(tasks,id,relative) || await readPublished(samples,id,relative);
        if(bytes) {
          if(!revision) return send(response,200,JSON.parse(bytes));
          return response.writeHead(200,{'Content-Type':'image/png','Cache-Control':'no-store'}).end(bytes);
        }
      }
    }
    const assetMatch=pathname.match(/^\/api\/jobs\/([a-f0-9-]{36})\/published\/(walk|run|idle|win|lose|portrait)$/);
    if(assetMatch && request.method==='GET') {
      const [,id,clip]=assetMatch;
      const directory=path.join(tasks,id);
      const profile=JSON.parse(await fs.readFile(path.join(directory,'character.json'),'utf8'));
      if(!/^[a-f0-9-]{36}$/.test(profile.modelVersion)) return send(response,404,{error:'未保存动作版本。'});
      const file=clip==='portrait'?path.join(directory,'reference.png'):['walk','run'].includes(clip)
        ?path.join(directory,'model-render',profile.modelVersion,clip+'-atlas.png')
        :path.join(directory,profile.stateFiles?.[clip]===clip+'-published.png'?clip+'-published.png':clip+'-atlas.png');
      const bytes=await fs.readFile(file);
      return response.writeHead(200,{'Content-Type':'image/png','Cache-Control':'no-store'}).end(bytes);
    }
    const stateRoute=pathname.match(/^\/api\/jobs\/([a-f0-9-]{36})\/states(?:\/(idle|win|lose))?$/);
    if(stateRoute && ['GET','PUT'].includes(request.method)) {
      const [,id,clip]=stateRoute;
      const directory=path.join(tasks,id);
      const job=JSON.parse(await fs.readFile(path.join(directory,'job.json'),'utf8'));
      await fs.access(path.join(directory,'approved.json'));
      if(job.directionMode!=='eight' || job.referenceKind!=='portrait') return send(response,409,{error:'缺少已确认定妆原图。'});
      const spec=stateSpec(directory,id);
      if(request.method==='PUT' && clip) {
        const chunks=[];
        let size=0;
        for await(const chunk of request) {
          size+=chunk.length;
          if(size>10*1024*1024) return send(response,413,{error:'图集不能超过 10 MB。'});
          chunks.push(chunk);
        }
        const png=Buffer.concat(chunks);
        if(!validPortrait(png) || png.readUInt32BE(16)!==2304 || png.readUInt32BE(20)!==192 || !decodedPng(png,192)) return send(response,400,{error:'需要 2304×192 的 12 帧 PNG。'});
        const file=path.join(directory,clip+'-manual.png');
        const temporary=file+'.'+randomUUID()+'.tmp';
        await fs.writeFile(temporary,png);
        await fs.rename(temporary,file);
        return send(response,201,{saved:true});
      }
      const states=await resolveStates(spec);
      if(!clip) return send(response,200,{...spec,clips:Object.fromEntries(Object.entries(states).map(([name,{version,frameCount}])=>[name,{version,frameCount}]))});
      if(!states[clip]) return send(response,404,{error:'该状态图尚未就绪。'});
      const expected=new URL(request.url,`http://${host}`).searchParams.get('version');
      if(expected && expected!==states[clip].version) return send(response,409,{error:'状态图集已更新。'});
      return response.writeHead(200,{'Content-Type':'image/png','Cache-Control':'no-store'}).end(states[clip].bytes);
    }
    if(pathname==='/api/side-jobs' && request.method==='POST') {
      const extensions={'image/png':'.png','image/jpeg':'.jpg','image/webp':'.webp'};
      const type=request.headers['content-type'];
      if(type && !Object.hasOwn(extensions,type)) return send(response,415,{error:'仅支持 PNG、JPEG 或 WebP。'});
      const chunks=[];
      let size=0;
      for await(const chunk of request) {
        size+=chunk.length;
        if(size>10*1024*1024) return send(response,413,{error:'参考图不能超过 10 MB。'});
        chunks.push(chunk);
      }
      if(type && !size) return send(response,400,{error:'参考文件为空。'});
      const id=randomUUID();
      const directory=path.join(__dirname,'side-jobs',id);
      await fs.mkdir(directory,{recursive:true});
      const source=path.join(directory,'reference'+(extensions[type] || '.png'));
      if(type) await fs.writeFile(source,Buffer.concat(chunks));
      else await fs.copyFile(path.join(__dirname,reference),source);
      const job={id,source,styleReference,kind:'portrait',output:path.join(directory,'portrait.png'),manifest:path.join(directory,'result.json')};
      await fs.writeFile(path.join(directory,'job.json'),JSON.stringify(job));
      return send(response,201,job);
    }
    const sideMatch=pathname.match(/^\/api\/side-jobs\/([a-f0-9-]{36})(\/image)?$/);
    if(sideMatch && request.method==='GET') {
      const [,id,image]=sideMatch;
      const directory=path.join(__dirname,'side-jobs',id);
      const job=JSON.parse(await fs.readFile(path.join(directory,'job.json'),'utf8'));
      const bytes=await (async()=>{
        const manifest=JSON.parse(await fs.readFile(path.join(directory,'result.json'),'utf8'));
        if(manifest.taskId!==id || manifest.referenceVersion!==id) return null;
        if(job.kind!=='portrait') return null;
        const data=await fs.readFile(path.join(directory,'portrait.png'));
        return validPortrait(data) ? data : null;
      })().catch(()=>null);
      if(!image) return send(response,200,{styleReference,...job,ready:!!bytes});
      if(!bytes) return send(response,404,{error:'定妆稿尚未就绪。'});
      return response.writeHead(200,{'Content-Type':'image/png','Cache-Control':'no-store'}).end(bytes);
    }
    if(request.method==='GET' && pathname==='/api/jobs') {
      const entries=await fs.readdir(tasks,{withFileTypes:true}).catch(error=>{
        if(error.code==='ENOENT') return [];
        throw error;
      });
      const jobs=[];
      for(const entry of entries) {
        if(!entry.isDirectory() || !/^[a-f0-9-]{36}$/.test(entry.name)) continue;
        const directory=path.join(tasks,entry.name);
        const file=path.join(directory,'job.json');
        try {
          const job=JSON.parse(await fs.readFile(file,'utf8'));
          if(job.id!==entry.name) continue;
          const approved=await fs.access(path.join(directory,'approved.json')).then(()=>true,()=>false);
          const character=await fs.readFile(path.join(directory,'character.json'),'utf8').then(JSON.parse).catch(()=>null);
          jobs.push({...job,approved,character,createdAt:(await fs.stat(file)).mtimeMs});
        } catch {}
      }
      return send(response,200,jobs.sort((first,second)=>second.createdAt-first.createdAt));
    }
    if(request.method==='POST' && pathname==='/api/jobs') {
      if(request.headers['content-type']!=='image/png') return send(response,415,{error:'请先确认定妆稿。'});
      const chunks=[];
      let size=0;
      for await(const chunk of request) {
        size+=chunk.length;
        if(size>10*1024*1024) return send(response,413,{error:'定妆稿不能超过 10 MB。'});
        chunks.push(chunk);
      }
      const png=Buffer.concat(chunks);
      if(!validPortrait(png)) return send(response,400,{error:'定妆稿必须是每边不超过 4096 像素的 PNG。'});
      const id=randomUUID();
      const directory=path.join(tasks,id);
      await fs.mkdir(directory,{recursive:true});
      const source=path.join(directory,'reference.png');
      await fs.writeFile(source,png);
      const job={id,referenceVersion:id,source,directory,referenceKind:'portrait',directionMode:'eight'};
      await fs.writeFile(path.join(directory,'job.json'),JSON.stringify(job,null,2));
      return send(response,201,job);
    }
    const model=pathname.match(/^\/api\/jobs\/([a-f0-9-]{36})\/model(?:\/([a-f0-9-]{36})|\/playback(?:\/(?:walk|run))?)?$/);
    if(model) {
      const [,id,version]=model;
      const parent=path.join(tasks,id);
      const sourceJob=JSON.parse(await fs.readFile(path.join(parent,'job.json'),'utf8'));
      if(sourceJob.directionMode!=='eight') return send(response,409,{error:'需要八向角色任务。'});
      await fs.access(path.join(parent,'approved.json'));
      const models=path.join(parent,'model-render');
      const playback=pathname.match(/\/playback(?:\/(walk|run))?$/);
      if(playback && (request.method==='GET' || (request.method==='POST' && !playback[1]))) {
        const job=JSON.parse(await fs.readFile(path.join(models,'active.json'),'utf8'));
        const directory=path.resolve(job.directory);
        if(path.dirname(directory)!==models || !/^[a-f0-9-]{36}$/.test(path.basename(directory))) return send(response,409,{error:'任务目录不匹配。'});
        const ready=await (async()=>{
          const manifest=JSON.parse(await fs.readFile(path.join(directory,'result.json'),'utf8'));
          if(manifest.taskId!==job.taskId || manifest.referenceVersion!==id) return false;
          for(const clip of ['walk','run']) {
            const png=await fs.readFile(path.join(directory,clip+'-atlas.png'));
            if(!validPortrait(png) || png.readUInt32BE(16)!==3072 || png.readUInt32BE(20)!==1536) return false;
          }
          return true;
        })().catch(()=>false);
        const clip=playback[1];
        const profile=path.join(parent,'character.json');
        if(request.method==='POST') {
          if(!ready) return send(response,409,{error:'动作图集尚未就绪。'});
          const states=await resolveStates(stateSpec(parent,id));
          if(Object.keys(states).length!==3) return send(response,409,{error:'请先完成三套状态精灵图。'});
          let body='';
          for await(const chunk of request) {
            body+=chunk;
            if(body.length>2048) return send(response,413,{error:'名称过长。'});
          }
          let input;
          try { input=JSON.parse(body); } catch { return send(response,400,{error:'无效的角色资料。'}); }
          const name=typeof input?.name==='string'?input.name.trim():'';
          if(!name || [...name].length>24 || /[\r\n\t]/.test(name)) return send(response,400,{error:'请输入 1–24 个字符的角色名。'});
          if(input.taskId!==job.taskId) return send(response,409,{error:'渲染版本已更新，请刷新后保存。'});
          const stateFiles={}, statePlayback={};
          for(const state of stateClips) {
            const {file,version,frameCount:count}=states[state];
            const settings=input.statePlayback?.[state];
            if(settings?.version!==version) return send(response,409,{error:'状态图集已更新，请刷新后再保存。'});
            const limit=(value,min,max,fallback)=>Number.isInteger(value)?Math.max(min,Math.min(max,value)):fallback;
            const first=limit(settings.first,1,count,1);
            statePlayback[state]={version,first,last:limit(settings.last,first,count,count),fps:limit(settings.fps,1,30,8)};
            stateFiles[state]=path.basename(file);
          }
          const character={id,name,taskId:job.taskId,modelVersion:path.basename(directory),statePlayback,stateFiles,walkStopFrame:Number.isInteger(input.walkStopFrame) && input.walkStopFrame>=1 && input.walkStopFrame<=16?input.walkStopFrame:1,savedAt:new Date().toISOString()};
          return send(response,200,{character:await publishCharacter(parent,character,stateFiles)});
        }
        if(!clip) return send(response,200,{ready,taskId:job.taskId,character:await fs.readFile(profile,'utf8').then(JSON.parse).catch(()=>null)});
        if(!ready) return send(response,404,{error:'图集尚未就绪。'});
        return response.writeHead(200,{'Content-Type':'image/png','Cache-Control':'no-store'}).end(await fs.readFile(path.join(directory,clip+'-atlas.png')));
      }
      if(request.method==='GET' && !version) return send(response,200,JSON.parse(await fs.readFile(path.join(models,'active.json'),'utf8')));
      if(request.method==='POST' && !version) {
        const next=randomUUID();
        await fs.mkdir(path.join(models,next,'input'),{recursive:true});
        return send(response,201,{version:next});
      }
      if(request.method==='PUT' && version) {
        const relative=new URL(request.url,`http://${host}`).searchParams.get('file')||'';
        const segments=relative.split('/');
        if(segments.length>6 || segments.some(part=>!part || /[<>:"\\|?*\x00-\x1f]|[. ]$/.test(part) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part)) || !/\.(fbx|png|jpe?g|webp|tga)$/i.test(relative)) return send(response,400,{error:'模型文件名或类型不支持。'});
        const directory=path.join(models,version);
        const input=path.join(directory,'input');
        await fs.access(input);
        const destination=path.join(input,...segments);
        const chunks=[];
        let length=0;
        for await(const chunk of request) {
          length+=chunk.length;
          if(length>100*1024*1024) return send(response,413,{error:'单个模型文件不能超过 100 MB。'});
          chunks.push(chunk);
        }
        if(!length) return send(response,400,{error:'文件为空。'});
        await fs.mkdir(path.dirname(destination),{recursive:true});
        await fs.writeFile(destination,Buffer.concat(chunks));
        if(/\.fbx$/i.test(relative)) {
          const job={taskId:id+'-model-'+version,referenceVersion:id,model:destination,directory,manifest:path.join(directory,'result.json')};
          await fs.writeFile(path.join(models,'active.json'),JSON.stringify(job));
          return send(response,201,job);
        }
        return send(response,201,{saved:true});
      }
    }
    const match=pathname.match(/^\/api\/jobs\/([a-f0-9-]{36})(?:\/([a-z_]+\.png|approve))?$/);
    if(match) {
      const [,id,action]=match;
      const directory=path.join(tasks,id);
      const job=JSON.parse(await fs.readFile(path.join(directory,'job.json'),'utf8'));
      if(action==='reference.png' && job.referenceKind==='portrait' && request.method==='GET') {
        const bytes=await fs.readFile(path.join(directory,'reference.png'));
        return response.writeHead(200,{'Content-Type':'image/png','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}).end(bytes);
      }
      const names=job.directionMode==='eight'?eightNames:resultNames;
      const ready=await result(directory,id,names);
      const approved=await fs.access(path.join(directory,'approved.json')).then(()=>true,()=>false);
      if(!action && request.method==='GET') return send(response,200,{...job,ready,approved});
      if(action==='approve' && request.method==='POST') {
        if(!ready) return send(response,409,{error:'三视图尚未齐全。'});
        await fs.writeFile(path.join(directory,'approved.json'),JSON.stringify({taskId:id,approvedAt:new Date().toISOString()}));
        return send(response,200,{approved:true});
      }
      if(ready && names.includes(action) && request.method==='GET') {
        const bytes=await fs.readFile(path.join(directory,action));
        return response.writeHead(200,{'Content-Type':'image/png','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}).end(bytes);
      }
    }
    const unityRoute=pathname.match(/^\/(unity-party|soko-sort)(?:\/(.*))?$/);
    if(request.method==='GET' && unityRoute) {
      const [,page,assetName]=unityRoute;
      if(assetName===undefined) return response.writeHead(302,{'Location':'/'+page+'/'}).end();
      const name=assetName || 'index.html';
      const build='party-sort-preview';
      if(!/^(?:[\w.-]+\/)*[\w.-]+$/.test(name) || name.split('/').some(segment=>segment==='.' || segment==='..')) return send(response,404,{error:'未找到构建文件。'});
      const enc=name.endsWith('.br')?'br':name.endsWith('.gz')?'gzip':null;
      const original=name.replace(/\.(br|gz)$/,'');
      const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.wasm':'application/wasm','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.json':'application/json'};
      const bytes=await fs.readFile(path.join(__dirname,'builds',build,name));
      const headers={'Content-Type':types[path.extname(original)] || 'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
      if(enc) headers['Content-Encoding']=enc;
      return response.writeHead(200,headers).end(bytes);
    }
    const asset=pathname==='/'?'batch-workflow.html':pathname.slice(1);
    if(request.method==='GET' && assets.has(asset)) {
      const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.png':'image/png'};
      return response.writeHead(200,{'Content-Type':types[path.extname(asset)],'Cache-Control':'no-store'}).end(await fs.readFile(path.join(__dirname,asset)));
    }
    send(response,404,{error:'未找到任务或文件。'});
  } catch(error) {
    if(!response.headersSent) send(response,error.code==='ENOENT'?404:500,{error:error.code==='ENOENT'?'未找到任务或文件。':'本地服务处理失败。'});
    else response.end();
  }
});

async function migrateCharacters() {
  for(const entry of await fs.readdir(tasks,{withFileTypes:true}).catch(error=>{if(error.code==='ENOENT')return [];throw error;})) {
    if(!entry.isDirectory() || !/^[a-f0-9-]{36}$/.test(entry.name)) continue;
    const directory=path.join(tasks,entry.name);
    const file=path.join(directory,'character.json');
    try {
      const original=await fs.readFile(file,'utf8');
      const profile=JSON.parse(original);
      if(profile.schemaVersion===1 || profile.id!==entry.name || !/^[a-f0-9-]{36}$/.test(profile.modelVersion)) continue;
      await fs.writeFile(path.join(directory,'character.legacy.json'),original,{flag:'wx'}).catch(error=>{if(error.code!=='EEXIST')throw error;});
      await publishCharacter(directory,profile);
    } catch(error) { if(error.code!=='ENOENT') process.stderr.write(`角色迁移失败 ${entry.name}：${error.message}\n`); }
  }
}

migrateCharacters().then(()=>server.listen(port,'127.0.0.1',()=>process.stdout.write(`工作台：http://${host}/\n`))).catch(error=>{process.stderr.write(error.message);process.exitCode=1;});
