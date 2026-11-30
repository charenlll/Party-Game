'use strict';

const get=id=>document.getElementById(id);
const sameServer=location.protocol==='http:' && location.hostname==='127.0.0.1';
const status=message=>{get('status').textContent=message;};
let current=null;
let rendered='';
const stylesGuide='游戏资产规格：每方向统一 96×96 透明 PNG，角色可见高度建议 76–80 像素，脚底最后一行固定为 y=87（从 0 开始），水平居中。硬像素边、无抗锯齿；如需缩小，用最近邻并检查轮廓。展示用整数倍放大。';
let original=null;
let side=null;
let sideRequest=false;
let sideJobId=null;
let sidePolling=false;
const preview=get('source-preview');
let originalSheetJob=null;
let originalViewUrls=[];

async function showOriginalViews(jobId) {
  if(originalSheetJob===jobId) return;
  originalSheetJob=jobId;
  const container=get('original-views');
  container.textContent='正在拆分高清原图…';
  originalViewUrls.forEach(url=>URL.revokeObjectURL(url));
  originalViewUrls=[];
  try {
    const sheet=new Image();
    sheet.src='/api/jobs/'+jobId+'/sheet.png';
    await sheet.decode();
    const parts=await Promise.all(['正面','左侧','背面'].map(async(label,index)=>{
      const start=Math.floor(index*sheet.naturalWidth/3);
      const width=Math.floor((index+1)*sheet.naturalWidth/3)-start;
      const height=sheet.naturalHeight;
      const canvas=document.createElement('canvas');
      canvas.width=width;
      canvas.height=height;
      canvas.getContext('2d').drawImage(sheet,start,0,width,height,0,0,width,height);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
      if(!blob) throw Error('无法导出 PNG');
      return {label,blob,width,height};
    }));
    if(originalSheetJob!==jobId) return;
    container.replaceChildren(...parts.map(({label,blob,width,height})=>{
      const url=URL.createObjectURL(blob);
      originalViewUrls.push(url);
      const figure=document.createElement('figure');
      figure.className='workflow-original';
      const caption=document.createElement('figcaption');
      caption.textContent=`${label} · ${width}×${height}`;
      const image=document.createElement('img');
      image.src=url;
      image.alt=label+'高清原图';
      const actions=document.createElement('div');
      actions.className='actions';
      originalActions(actions,url,label+'原图');
      figure.append(caption,image,actions);
      return figure;
    }));
  } catch {
    if(originalSheetJob===jobId) {
      originalSheetJob=null;
      container.textContent='高清原图拆分失败，请刷新重试。';
    }
  }
}
function originalActions(container,url,label) {
  const link=document.createElement('a');
  link.className='button';
  link.href=url;
  link.target='_blank';
  link.rel='noopener';
  link.textContent='查看'+label;
  const copy=document.createElement('button');
  copy.type='button';
  copy.textContent='复制'+label;
  copy.addEventListener('click',async()=>{
    try {
      const blob=fetch(url).then(response=>{
        if(!response.ok) throw Error('无法读取原图');
        return response.blob();
      });
      await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);
      copy.textContent='已复制'+label;
    } catch {
      copy.textContent='复制失败，请打开原图复制';
    }
  });
  container.replaceChildren(link,copy);
  container.hidden=false;
}
const defaultSource=preview.src;

async function copyText() {
  try { await navigator.clipboard.writeText(get('prompt').value); }
  catch { get('prompt').focus(); get('prompt').select(); }
}

get('source-file').addEventListener('change',event=>{
  if(!event.target.files[0]) return;
  if(original) URL.revokeObjectURL(original);
  original=URL.createObjectURL(event.target.files[0]);
  sideJobId=null;
  get('portrait-original').hidden=true;
  if(sideRequest) {
    sideRequest=false;
    get('prompt').value='';
    get('copy').disabled=true;
    get('standardize').disabled=false;
    history.replaceState(null,'',location.pathname);
    status('参考图已更换，正在准备新定妆任务。');
  }
  get('source-file-name').textContent=event.target.files[0].name;
  get('source-file-name').title=event.target.files[0].name;
  preview.src=original;
  side=null;
  get('side-file-name').textContent='尚无定妆候选';
  get('create').hidden=true;
  get('create').disabled=true;
  createSideTask();
});

function showSideRequest(job) {
  sideRequest=true;
  get('standardize').disabled=true;
  get('standardize').hidden=true;
  get('prompt').value=`请读取随请求附上的原始角色图片，再读取风格参考：${job.styleReference || job.source}。两张图都要实际读取并传给生图工具：原始角色图片决定身份、发型、服装、配色及非对称特征；风格图只决定身形夸张程度、像素表现和细节密度，不复制图中人物的发型或服装。任一图读不到就停止并报告，不自行替换。
严格以风格图的视觉比例为准，不套固定头身数。头部适度放大，肩胯和躯干结构清楚，四肢紧凑但保留清晰的肘、膝和手脚，不画成极端幼态的大头豆丁，也不要只给写实比例套像素滤镜。复现参考的深色阶梯描边、分块像素阴影和细腻但清楚的色阶，避免粗颗粒马赛克、平涂图标和柔化渐变。
全身中立站姿，脸和躯干朝屏幕右侧斜转约 30–45°，双手略离躯干，发梢和脚完整可见。透明背景，不加投影或新配件。保留高清 PNG，每边不超过 4096 像素，文件不超过 10 MB。交付前与风格图并排检查比例、描边和分块明暗，不符合先修正，不写完成清单。`;
  get('copy').disabled=false;
  get('prompt').value=get('prompt').value.replace('请读取随请求附上的原始角色图片','请先读取指定参考文件，读不到就报告并停止，不要使用其他图片')+
    `\n任务编号与参考版本：${job.id}\n输入文件：${job.source}\n输出文件：${job.output}\n输出通过规格检查后，最后写入 ${job.manifest}，内容：${JSON.stringify({taskId:job.id,referenceVersion:job.id})}。不要修改参考或任务文件；无法生成或写入时不要创建完成清单。`;
  status('等待定妆稿回传。复制请求到同一工作区的新对话即可，无需附图。');
}

async function createSideTask() {
  const control=get('standardize');
  const input=get('source-file');
  const file=input.files[0];
  if(sideJobId || input.disabled) return;
  control.disabled=input.disabled=true;
  try {
    const job=await request('/api/side-jobs',{method:'POST',...(file?{headers:{'Content-Type':file.type},body:file}:{})});
    side=null;
    get('create').hidden=true;
    get('create').disabled=true;
    get('side-file-name').textContent='等待自动回传';
    sideJobId=job.id;
    history.replaceState(null,'',location.pathname+'?side='+job.id);
    showSideRequest(job);
  } catch(error) { status(error.message); }
  finally {
    control.disabled=Boolean(sideJobId);
    control.hidden=Boolean(sideJobId);
    input.disabled=false;
  }
}

get('standardize').addEventListener('click',createSideTask);

async function refreshSide() {
  if(!sideJobId || sidePolling || side) return;
  sidePolling=true;
  const id=sideJobId;
  try {
    const job=await request('/api/side-jobs/'+id);
    if(sideJobId!==id) return;
    if(job.kind!=='portrait') {
      sideJobId=null;
      history.replaceState(null,'',location.pathname);
      status('这是旧侧身任务，原文件已保留。请选择参考图或创建新的定妆任务。');
      return;
    }
    if(!sideRequest) showSideRequest(job);
    if(!job.ready) return;
    const response=await fetch('/api/side-jobs/'+id+'/image');
    if(!response.ok) throw Error('定妆稿读取失败。');
    const file=new File([await response.blob()],'portrait.png',{type:'image/png'});
    if(sideJobId!==id || side) return;
    await acceptSideCandidate(file,id);
  } catch(error) { if(sideJobId===id) status(error.message); }
  finally { sidePolling=false; }
}

async function acceptSideCandidate(file,id) {
  const url=URL.createObjectURL(file);
  try {
    const image=new Image();
    image.src=url;
    await image.decode();
    if(sideJobId!==id) return;
    if(file.type!=='image/png' || image.width>4096 || image.height>4096) throw Error('定妆稿必须是每边不超过 4096 像素的 PNG。');
    const canvas=document.createElement('canvas');
    canvas.width=image.width;
    canvas.height=image.height;
    const context=canvas.getContext('2d');
    context.drawImage(image,0,0);
    const pixels=context.getImageData(0,0,canvas.width,canvas.height).data;
    if(!pixels.some((value,index)=>index%4===3 && value===0) || !pixels.some((value,index)=>index%4===3 && value>0)) throw Error('定妆稿需要有可见角色和透明背景。');
    side=file;
    get('side-file-name').textContent='定妆候选已回传';
    const originalUrl='/api/side-jobs/'+id+'/image';
    preview.src=originalUrl;
    originalActions(get('portrait-original'),originalUrl,'定妆原图');
    get('create').disabled=false;
    get('create').hidden=false;
    status('请对照风格参考检查身形、像素描边和右前方斜向姿势，确认后创建八向任务。');
  } catch(error) {
    if(sideJobId===id) {
      get('side-file-name').textContent='回传结果不符合规范';
      status(error.message);
      preview.src=original || defaultSource;
    }
  }
  finally { URL.revokeObjectURL(url); }
}
const storageKey='pixel-party-active-view-job';
const validId=id=>typeof id==='string' && /^[a-f0-9-]{36}$/.test(id);

function remember(job) {
  history.replaceState(null,'','#'+job.id);
  try { localStorage.setItem(storageKey,JSON.stringify(job)); } catch {}
}

async function request(url,options) {
  const response=await fetch(url,options);
  const value=await response.json();
  if(!response.ok) throw Error(value.error);
  return value;
}

const eightViews=[['↓ 正面','front'],['↙ 左前','front_left'],['← 左侧','left'],['↖ 左后','back_left'],['↑ 背面','back'],['↗ 右后','back_right'],['→ 右侧','right'],['↘ 右前','front_right']];
const grassVectors={back_left:[-1,-1],back:[0,-1],back_right:[1,-1],left:[-1,0],right:[1,0],front_left:[-1,1],front:[0,1],front_right:[1,1]};
let grassX=50;
let grassY=72;
let grassFacing='front';
let grassJob=null;
let grassTimer=null;
let grassFrame=0;
let grassSettling=false;
let modelPlayback=null;
let grassClip='walk';
const grassStopSelect=get('grass-stop-frame');
for(let frame=1;frame<=16;frame++) grassStopSelect.add(new Option('第 '+frame+' 帧',frame));
const grassStopKey=()=> 'grass-stop-frame:'+modelPlayback.taskId;
let savedGrassStopFrame='1';
const grassStopSave=get('grass-stop-save');
const grassStopStatus=get('grass-stop-status');
grassStopSelect.addEventListener('change',()=>{
  grassStopSave.disabled=grassStopSelect.value===savedGrassStopFrame;
  grassStopStatus.textContent=grassStopSave.disabled?'':'预览中，尚未保存';
  drawGrass();
});
grassStopSave.addEventListener('click',()=>{
  if(!modelPlayback) return;
  try { localStorage.setItem(grassStopKey(),grassStopSelect.value); }
  catch { grassStopStatus.textContent='无法保存，请检查浏览器存储设置。'; return; }
  savedGrassStopFrame=grassStopSelect.value;
  grassStopSave.disabled=true;
  grassStopStatus.textContent='已保存第 '+savedGrassStopFrame+' 帧';
});
const modelAction=()=>grassClip;
const modelInterval=()=> (modelAction()==='run'?625:1167)/16;

function stopGrassAnimation() {
  grassSettling=false;
  clearInterval(grassTimer);
  grassTimer=null;
  get('grass-animation').hidden=true;
  get('grass-sprite').hidden=!grassJob;
  if(modelPlayback) drawGrass();
}

function animateGrass(loop=false,startFrame=0) {
  stopGrassAnimation();
  if(!walkImage || !grassJob || get('walk-panel').dataset.parent!==grassJob) return;
  const row=eightViews.findIndex(([,name])=>name===grassFacing);
  const canvas=get('grass-animation');
  const context=canvas.getContext('2d');
  const atlas=modelPlayback?.images[modelAction()] || walkImage;
  const size=modelPlayback?192:96;
  let frame=startFrame;
  const tick=()=>{
    if(frame===(modelPlayback?16:8)) {
      if(!loop || grassSettling) return stopGrassAnimation();
      frame=0;
    }
    context.clearRect(0,0,canvas.width,canvas.height);
    context.imageSmoothingEnabled=false;
    grassFrame=frame;
    context.drawImage(atlas,frame++*size,row*size,size,size,0,0,canvas.width,canvas.height);
  };
  get('grass-sprite').hidden=true;
  canvas.hidden=false;
  tick();
  grassTimer=setInterval(tick,modelPlayback?modelInterval():walkInterval());
  drawGrass();
}

function drawGrass() {
  const actor=get('grass-actor');
  actor.style.left=grassX+'%';
  actor.style.top=grassY+'%';
  const sprite=get('grass-sprite');
  sprite.hidden=!grassJob || Boolean(modelPlayback);
  get('grass-marker').hidden=Boolean(grassJob);
  get('grass-stop-setting').hidden=!modelPlayback;
  grassStopSave.hidden=grassStopStatus.hidden=!modelPlayback;
  if(modelPlayback && !grassTimer) {
    const canvas=get('grass-animation');
    const context=canvas.getContext('2d');
    const row=eightViews.findIndex(([,name])=>name===grassFacing);
    context.clearRect(0,0,canvas.width,canvas.height);
    context.imageSmoothingEnabled=false;
    context.drawImage(modelPlayback.images.walk,(Number(grassStopSelect.value)-1)*192,row*192,192,192,0,0,canvas.width,canvas.height);
    canvas.hidden=false;
  } else if(grassJob && !modelPlayback) {
    const url='/api/jobs/'+grassJob+'/'+grassFacing+'.png';
    if(sprite.getAttribute('src')!==url) sprite.src=url;
  }
  get('grass-status').textContent=(modelPlayback?'八向动作已接入 · '+(!grassTimer?'停止姿态':modelAction()==='run'?'奔跑':'走路'):grassJob?'静态八向移动预览 · 等待动作图集':'占位移动预览 · 等待确认八向稿')+' · '+eightViews.find(([,name])=>name===grassFacing)[0];
}

function moveGrass(direction,stepSize=24) {
  if(direction==='reset') {
    grassX=50;
    grassY=72;
    grassFacing='front';
  } else if(Object.hasOwn(grassVectors,direction)) {
    grassSettling=false;
    const [horizontal,vertical]=grassVectors[direction];
    const field=get('grass-field');
    const step=stepSize/Math.hypot(horizontal,vertical);
    const actor=get('grass-actor');
    const xMargin=(actor.offsetWidth/2+16)*100/field.clientWidth;
    const minY=(actor.offsetHeight*.87+18)*100/field.clientHeight;
    const maxY=100-(actor.offsetHeight*.13+16)*100/field.clientHeight;
    grassX=Math.max(xMargin,Math.min(100-xMargin,grassX+horizontal*step*100/field.clientWidth));
    grassY=Math.min(maxY,Math.max(minY,grassY+vertical*step*100/field.clientHeight));
    grassFacing=direction;
  } else return;
  drawGrass();
  if(direction==='reset') stopGrassAnimation();
  else if(!grassTimer || grassPlaybackFacing!==grassFacing || grassPlaybackClip!==grassClip) {
    grassPlaybackFacing=grassFacing;
    grassPlaybackClip=grassClip;
    animateGrass(true,grassTimer?grassFrame:0);
  }
}

let grassPlaybackFacing=null;
let grassPlaybackClip=null;
let grassMovingSince=null;
const grassField=get('grass-field');
const grassKeys=new Set();
let grassMovement=null;
function stopGrassMovement(settle=false) {
  grassMovingSince=null;
  grassKeys.clear();
  clearInterval(grassMovement);
  grassMovement=null;
  if(settle===true && grassTimer) grassSettling=true;
  else stopGrassAnimation();
}
function stepGrassKeys() {
  const x=Number(grassKeys.has('d'))-Number(grassKeys.has('a'));
  const y=Number(grassKeys.has('s'))-Number(grassKeys.has('w'));
  const direction=Object.keys(grassVectors).find(name=>grassVectors[name][0]===x && grassVectors[name][1]===y);
  if(!direction) {
    grassMovingSince=null;
    stopGrassAnimation();
    return;
  }
  const now=performance.now();
  grassMovingSince ??=now;
  const elapsed=now-grassMovingSince;
  const progress=Math.max(0,Math.min(1,(elapsed-2000)/450));
  const acceleration=progress*progress*(3-2*progress);
  grassClip=modelPlayback && elapsed>=2000?'run':'walk';
  moveGrass(direction,5+(modelPlayback?4*acceleration:0));
}
grassField.addEventListener('keydown',event=>{
  const key=event.code.startsWith('Key')?event.code.slice(3).toLowerCase():'';
  if(event.target!==grassField || !['w','a','s','d'].includes(key) || event.altKey || event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  grassKeys.add(key);
  if(!grassMovement) {
    stepGrassKeys();
    grassMovement=setInterval(stepGrassKeys,45);
  }
});
window.addEventListener('keyup',event=>{
  if(grassKeys.delete(event.code.slice(3).toLowerCase()) && !grassKeys.size) stopGrassMovement(true);
});
grassField.addEventListener('blur',stopGrassMovement);
window.addEventListener('blur',stopGrassMovement);
grassField.addEventListener('click',event=>{
  grassActor.classList.toggle('is-selected',grassActor.contains(event.target));
  for(const handle of grassActor.querySelectorAll('.grass-handle')) handle.hidden=!grassActor.classList.contains('is-selected');
  if(!event.target.closest('button')) grassField.focus({preventScroll:true});
});
const grassActor=get('grass-actor');
for(const [corner,xSign,ySign] of [['nw',-1,-1],['ne',1,-1],['sw',-1,1],['se',1,1]]) {
  const handle=document.createElement('span');
  handle.className='grass-handle';
  handle.dataset.corner=corner;
  handle.hidden=true;
  let drag=null;
  handle.addEventListener('pointerdown',event=>{
    event.preventDefault();
    stopGrassMovement();
    handle.setPointerCapture(event.pointerId);
    drag={x:event.clientX,y:event.clientY,size:grassActor.offsetWidth};
  });
  handle.addEventListener('pointermove',event=>{
    if(!drag) return;
    const delta=((event.clientX-drag.x)*xSign+(event.clientY-drag.y)*ySign)*.65;
    const limit=Math.min(240,grassField.clientWidth*.7,grassField.clientHeight*.46);
    const size=Math.max(56,Math.min(limit,drag.size+delta));
    grassActor.style.width=grassActor.style.height=size+'px';
  });
  handle.addEventListener('lostpointercapture',()=>{drag=null;});
  grassActor.append(handle);
}
get('grass-reset').addEventListener('click',()=>{
  stopGrassMovement();
  grassClip='walk';
  moveGrass('reset');
  grassField.focus({preventScroll:true});
});

function prompt(job) {
  if(job.directionMode==='eight') return `任务：八方向像素中立站姿
任务编号：${job.id}
参考版本：${job.referenceVersion}
定妆立绘绝对路径：${job.source}
方向参考目录：C:\\Users\\11641\\Downloads\\八方向图序列帧参考
输出目录：${job.directory}
先读取指定定妆立绘，读不到就停止，不替换参考。它是角色身份、比例、服装、配色和画风的唯一参考。持斧旅人只参考镜头与遮挡，不复制它的装备或造型。
严格沿用已确认定妆稿的头、躯干和四肢比例及像素描边，不套固定头身数，不在八向阶段擅自改变身形或画风。
共制作八张独立图；不生成拼图，不镜像、翻转或替用其他方向。只改变角色朝向，固定轻俯视镜头。正斜向以脸与胸口为主，后斜向以肩背为主，纯侧面鼻尖朝指定屏幕方向，背面不露脸。按角色自身左右保留非对称特征，允许自然遮挡，不换边；关键不可见细节无法确认就报告。
全身中立站姿，透明背景，无投影、文字或道具新增。保留高清尺寸；统一完整画布、像素比例、地面原点和留边，不按人物外框分别裁边、缩放或居中。
输出文件绝对路径：
${eightViews.map(([label,name])=>label+'：'+job.directory+'\\'+name+'.png').join('\n')}
检查每个方向的朝向、透明边缘、画布一致性、脚底对齐及非对称归属；只返修有问题的方向。八张都通过后，最后写入 ${job.directory}\\result.json，内容：${JSON.stringify({taskId:job.id,referenceVersion:job.referenceVersion})}。未通过不写清单，不覆盖定妆或历史任务。`;
  return `请完成这个本地角色制作任务，不要只在聊天里返回图片。
参考文件：${job.source}
${job.referenceKind==='portrait'?'此文件是已确认的斜向定妆立绘，以其为造型基准，不沿用它的朝向。':'此任务沿用创建时的旧参考；新任务应先制作斜向定妆立绘。'}${stylesGuide} 母图可先高分辨率生成；等宽切分后用同一变换对整组对齐到 96×96，不能逐格自适应缩放。
任务目录：${job.directory}
先读取并观察上述参考图。自动提取两类约束，无需询问用户：①角色辨识特征（头身比、体型、发型轮廓和发色、五官、服装剪裁和配色、鞋履及可见配件）；②画风（像素颗粒与边缘、描边颜色与粗细、主色板、明暗分块、细节密度和 Q 版比例）。只根据可见信息提取，不把原图的三分之四角度、姿势或背景视为身份特征；不可见的背面按已有结构保守补全，不新增装饰。
把提取到的两类约束具体写入同一次生图请求，并传入原参考图，不要只写“保持一致”。只调用一次生图，输出一张横向三栏等宽像素角色设定母图，从左到右严格是正面、左侧（鼻尖朝屏幕左）、背面。单图内角色头身比、身高、轮廓、描边、色板、轻俯视镜头和脚底基线统一。每格全身中立站姿，双手略离躯干，不跨格、不截脚。透明背景，无地面、阴影、网格、标签或新增道具。
正面露双肩，左侧只露近侧眼，背面不露五官。不要另生右侧。
将原母图保存为 sheet.png；优先使用宽度可被 3 整除的画布。若工具固定尺寸，可在右侧最多补 2 px 全透明像素后对副本等宽切分，不改原母图，不裁掉角色。输出 front.png、left.png、back.png，保持相同画布、真实透明通道和共同脚底线，不对单格缩放。逐格检查边界留白、角色朝向、透明背景和脚底，失败则报告原因，不写完成清单。
在这四张 PNG 全部写完后，最后在同一目录写 result.json，内容严格为：${JSON.stringify({taskId:job.id,referenceVersion:job.referenceVersion})}
不要改 job.json，不要写 approved.json，不要覆盖其他任务。页面会自动接收整组，由用户确认。如果无法调用生图或无法写入该路径，请明确报告，不要宣称已回传。`;
}

function show(job) {
  const eight=job.directionMode==='eight';
  const demoJob=eight && job.ready && job.approved?job.id:null;
  if(grassJob!==demoJob) {
    grassJob=demoJob;
    drawGrass();
  }
  get('views-step').textContent=eight?'01 八向校准':'01 三视图 · 历史';
  get('walk-step').hidden=!eight;
  get('walk-step').textContent='02 模型转像素';
  get('legacy-original-title').hidden=eight;
  get('original-views').hidden=eight;
  get('direction-image-title').textContent=eight?'八张独立高清方向稿':'游戏方向稿';
  if(job.referenceKind==='portrait' && !sideJobId && !original && get('portrait-original').dataset.job!==job.id) {
    const url='/api/jobs/'+job.id+'/reference.png';
    preview.src=url;
    originalActions(get('portrait-original'),url,'定妆原图');
    get('portrait-original').dataset.job=job.id;
  }
  const panel=get('walk-panel');
  if(panel.dataset.parent!==job.id) {
    panel.dataset.parent=job.id;
    resetWalk();
  }
  panel.hidden=!eight || !job.ready || !job.approved;
  if(panel.hidden) get('walk-step').removeAttribute('aria-current');
  else if(!get('walk-request').hidden) get('walk-step').setAttribute('aria-current','step');
  current=job;
  const requestText=prompt(job);
  if(!sideRequest && get('prompt').value!==requestText) get('prompt').value=requestText;
  get('copy').disabled=false;
  get('review').hidden=!job.ready;
  if(!job.ready) return status(eight?'等待八张独立方向稿和完成清单。':'等待历史三视图结果。');
  const key=job.id+job.approved;
  if(rendered!==key) {
    if(!eight) showOriginalViews(job.id);
    rendered=key;
    const views=eight?eightViews:[['正面','front'],['左侧','left'],['背面','back']];
    get('images').replaceChildren(...views.map(([label,name],index)=>{
      const figure=document.createElement('figure');
      const caption=document.createElement('figcaption');
      caption.textContent=label;
      const frame=document.createElement('div');
      frame.className='workflow-image';
      const image=document.createElement('img');
      image.alt=label;
      image.src=`/api/jobs/${job.id}/${name}.png`;
      frame.append(image);
      figure.append(caption,frame);
      if(eight) {
        const actions=document.createElement('div');
        actions.className='actions';
        originalActions(actions,image.src,label+'原图');
        figure.append(actions);
      }
      return figure;
    }));
  }
  get('review-title').textContent=(eight?'01 · 八方向图':'历史三视图')+(job.approved?' · 已确认':' · 待确认');
  get('approve').hidden=job.approved;
  status(job.approved?'整组已确认。':'已自动收到整组结果，请检查角色一致性后确认。');
}

let polling=false;
async function refresh() {
  if(sideJobId) return refreshSide();
  if(!current || polling) return;
  const id=current.id;
  polling=true;
  try {
    const job=await request('/api/jobs/'+id);
    if(current?.id===id && !(current.approved && !job.approved)) {
      show(job);
      remember(job);
      if(job.directionMode==='eight' && job.ready && job.approved && get('walk-request').hidden) {
        const response=await fetch('/api/jobs/'+id+'/model');
        if(response.ok && current?.id===id && !sideJobId) showModelRequest(await response.json());
      }
      if(job.directionMode==='eight' && job.ready && job.approved) await refreshModelPlayback(id);
      if(current?.id===id && modelPlayback && !sideJobId) await refreshStates(id);
    }
  } catch(error) { if(current?.id===id) status('读取任务失败：'+error.message); }
  finally { polling=false; }
}

get('create').addEventListener('click',async()=>{
  if(!side) return;
  get('create').disabled=true;
  try {
    const job=await request('/api/jobs',{method:'POST',headers:{'Content-Type':'image/png'},body:side});
    sideRequest=false;
    sideJobId=null;
    get('standardize').disabled=false;
    history.replaceState(null,'',location.pathname);
    show(job);
    remember(job);
  } catch(error) { status('创建任务失败：'+error.message); }
  finally { get('create').disabled=!side; }
});
get('copy').addEventListener('click',copyText);
get('approve').addEventListener('click',async()=>{
  const job=current;
  try {
    const images=[...get('images').querySelectorAll('img')];
    await Promise.all(images.map(image=>image.decode()));
    await request('/api/jobs/'+job.id+'/approve',{method:'POST'});
    if(current?.id===job.id) show({...job,approved:true});
  } catch(error) { status('未能确认，请检查预览图片：'+error.message); }
});

async function initialize() {
  if(!location.search && !location.hash) {
    for(const section of document.querySelector('main').children) section.hidden=section.id!=='workshop-home';
    return;
  }
  const sideId=new URLSearchParams(location.search).get('side');
  setInterval(refresh,2000);
  if(validId(sideId)) {
    sideJobId=sideId;
    await refresh();
    return;
  }
  if(new URLSearchParams(location.search).has('library')) {
    get('stage-nav').hidden=true;
    get('grass-demo').hidden=true;
    get('final-demo').hidden=true;
    document.querySelector('.hero h1').textContent='角色库';
    document.querySelector('.hero p').textContent='点击立绘打开角色。';
    document.querySelector('.workflow-steps').hidden=true;
    document.querySelector('.workflow-layout').hidden=true;
    const library=document.createElement('section');
    library.className='character-gallery';
    library.setAttribute('aria-label','本机角色');
    document.querySelector('main').append(library);
    library.textContent='正在读取角色…';
    try {
      const jobs=(await request('/api/jobs')).filter(job=>job.approved && job.directionMode==='eight' && job.character?.name);
      library.textContent=jobs.length?'':'暂无已保存角色。';
      for(const job of jobs) {
        const link=document.createElement('a');
        link.className='button gallery-character';
        link.href='/#'+job.id;
        const art=document.createElement('span');
        art.className='gallery-character-art';
        const placeholder=document.createElement('span');
        placeholder.textContent='暂无立绘';
        const image=document.createElement('img');
        image.alt='';
        placeholder.textContent='正在加载立绘…';
        image.hidden=true;
        image.addEventListener('load',()=>{image.hidden=false;placeholder.hidden=true;});
        image.addEventListener('error',()=>{placeholder.textContent='立绘加载失败';});
        image.src=job.character.resources?.portrait?.url || '/api/jobs/'+job.id+'/published/portrait';
        art.append(placeholder,image);
        const name=document.createElement('strong');
        name.textContent=job.character.name;
        link.append(art,name);
        library.append(link);
      }
    } catch(error) { library.textContent='角色库读取失败：'+error.message; }
    return;
  }
  const id=location.hash.slice(1);
  let cached;
  try { cached=JSON.parse(localStorage.getItem(storageKey)); } catch {}
  if(validId(id)) {
    if(cached?.id===id) show(cached);
    else current={id};
  } else {
    status('请更换参考图，开始新的八向角色任务。');
  }
  if(current?.id) await refresh();
}

let walkImage=null;
let walkTimer=null;
function stopWalk() {
  clearInterval(walkTimer);
  walkTimer=null;
  get('walk-play').textContent='播放';
}
function drawWalk() {
  const context=get('walk-image').getContext('2d');
  context.clearRect(0,0,96,96);
  if(!walkImage) return;
  const size=modelPlayback?192:96;
  context.imageSmoothingEnabled=false;
  context.drawImage(walkImage,Number(get('walk-frame').value)*size,Number(get('walk-direction').value)*size,size,size,0,0,96,96);
}

function resetWalk() {
  publishedPlayback={};
  get('state-showcase-items').replaceChildren();
  stateImages=null;
  stopStatePreview();
  get('states-panel').hidden=true;
  get('states-preview').hidden=true;
  modelPlayback=null;
  get('character-save').hidden=true;
  get('character-name').value='';
  get('character-save-status').textContent='';
  stopGrassAnimation();
  stopWalk();
  get('walk-frame').value=0;
  get('walk-direction').value=0;
  let fps=10;
  try { fps=Number(localStorage.getItem('walk-fps:'+get('walk-panel').dataset.parent))||10; } catch {}
  get('walk-fps').value=Math.max(4,Math.min(20,fps));
  walkImage=null;
  get('walk-preview').hidden=true;
  get('walk-request').hidden=true;
  get('walk-copy').hidden=true;
  get('walk-status').textContent='';
}

async function refreshModelPlayback(id) {
  const route='/api/jobs/'+id+'/model/playback';
  const response=await fetch(route);
  if(response.status===404) return;
  if(!response.ok) throw Error('无法读取模型动作。');
  const {ready,taskId,character}=await response.json();
  if(!ready || current?.id!==id || sideJobId || modelPlayback?.taskId===taskId) return;
  const images=Object.fromEntries(await Promise.all(['walk','run'].map(async clip=>{
    const image=new Image();
    image.src=route+'/'+clip;
    await image.decode();
    if(image.naturalWidth!==3072 || image.naturalHeight!==1536) throw Error('模型图集尺寸不符。');
    return [clip,image];
  })));
  if(current?.id!==id || sideJobId) return;
  stopWalk();
  stopGrassAnimation();
  modelPlayback={taskId,images};
  const publishedStop=character?.walkStopFrame;
  grassStopSelect.value=String(Number.isInteger(publishedStop) && publishedStop>=1 && publishedStop<=16 ? publishedStop : 1);
  try {
    const frame=Number(localStorage.getItem(grassStopKey()));
    if(Number.isInteger(frame) && frame>=1 && frame<=16) grassStopSelect.value=String(frame);
  } catch {}
  savedGrassStopFrame=grassStopSelect.value;
  grassStopSave.disabled=true;
  grassStopStatus.textContent='';
  publishedPlayback=character?.resources?.states || character?.statePlayback || {};
  get('character-name').value=character?.name || '';
  get('character-save-status').textContent=character?.taskId===taskId?'已保存，可在角色库和派对大厅找到。':'动作已就绪，请命名并保存。';
  walkImage=images[modelAction()];
  get('walk-frame').value=0;
  get('walk-preview').hidden=false;
  get('walk-status').textContent='走路与奔跑图集已接入：点击草地后用 WASD 试走。';
  drawWalk();
  drawGrass();
}


let stateImages=null;
let publishedPlayback={};
let stateTimer=null;
let confirmedStateRange=null;
let stateVersions={};
const stateRangeKey=(clip=get('states-clip').value)=>'state-range:'+current?.id+':'+clip+':'+stateVersions[clip];
const savedPlayback=clip=>{
  const saved=publishedPlayback[clip];
  return saved && (!saved.version || saved.version===stateVersions[clip]) ? saved : undefined;
};
function stateRange(image,values) {
  const count=image.naturalWidth/192;
  const clamp=(value,min,max,fallback)=>Math.max(min,Math.min(max,Math.round(Number(value)||fallback)));
  const first=clamp(values?.first,1,count,1);
  return {first,last:clamp(values?.last,first,count,count),fps:clamp(values?.fps,1,30,8)};
}
function showStateRange(range,image) {
  confirmedStateRange=range;
  get('states-confirm').disabled=true;
  get('states-settings-status').textContent=`已应用：第 ${range.first}–${range.last} 帧 · ${range.fps} FPS`;
  for(const key of ['first','last']) get('states-'+key).max=image.naturalWidth/192;
  for(const [key,value] of Object.entries(range)) get('states-'+key).value=value;
  drawState(range.first-1);
}
function restoreStateRange() {
  const image=stateImages?.[get('states-clip').value];
  let saved;
  try { saved=JSON.parse(localStorage.getItem(stateRangeKey())); } catch {}
  if(image) showStateRange(stateRange(image,saved ?? savedPlayback(get('states-clip').value)),image);
  else {confirmedStateRange=null;drawState();}
}
function stopStatePreview() {
  clearInterval(stateTimer);
  stateTimer=null;
  get('states-play').textContent='播放';
}
function drawState(frame=0) {
  const image=stateImages?.[get('states-clip').value];
  get('states-preview').hidden=!image;
  if(!image) return;
  const canvas=get('states-canvas');
  const context=canvas.getContext('2d');
  context.clearRect(0,0,192,192);
  context.imageSmoothingEnabled=false;
  context.drawImage(image,frame*192,0,192,192,0,0,192,192);
}
async function refreshStates(id) {
  const endpoint='/api/jobs/'+id+'/states';
  const job=await request(endpoint);
  if(current?.id!==id || sideJobId) return;
  get('states-panel').hidden=false;
  const prompt=`使用当前环境的 imagegen 生图能力。
任务编号：${job.taskId}
参考版本：${job.referenceVersion}
定妆原图绝对路径：${job.source}
输出绝对路径：${Object.entries(job.outputs).map(([clip,file])=>clip+'='+file).join('\n')}
先读取已确认的定妆原图。读取失败请停止报告，不替换参考。所有状态都基于此图绘制，保留斜向镜头、角色比例、脸、发型、服装、色板和非对称配件。固定骨盆原点、脚底与画布，不逐帧裁边、居中、缩放或镜像。优先保留同一底稿，只修改实际运动区域。
三个状态各制作八张正序帧，不制作回程、不要求末帧接首帧，播放器会按 1→8→2→1 往返且不重复端点。待机轻微摆头；胜利逐渐微笑并小幅庆祝；失败逐渐垂头收肩。三个状态都必须有可辨识的睁眼、半闭、闭眼变化，闭眼仍保持对应情绪。不要移动脚或改变镜头。
每套打包为 1536×192 RGBA PNG，横排八格。背景必须是真透明：背景像素 alpha=0，不画棋盘格、纯色底、杂色斑、投影或光晕。逐格把帧分别叠在浅底和深底检查，清除角色以外的残色与孤立像素，不损伤角色边缘。逐帧和往返连播验收；不通过仅修问题帧，最多初稿加三轮，仍失败则保留候选并报告。
三套都通过后最后写 ${job.manifest}，内容 ${JSON.stringify({taskId:job.taskId,referenceVersion:job.referenceVersion})}。不改定妆原图或走跑图集。`;
  if(get('states-prompt').value!==prompt) get('states-prompt').value=prompt;
  const clips=Object.keys(job.clips || {});
  const versions=Object.fromEntries(clips.map(clip=>[clip,job.clips[clip].version]));
  if(!clips.length) {
    stopStatePreview();
    stateImages=null;
    get('states-preview').hidden=true;
    get('character-save').hidden=true;
    get('states-status').textContent='等待三张状态图集与完成清单。';
    return;
  }
  if(stateImages && JSON.stringify(versions)===JSON.stringify(stateVersions)) return;
  const images=await Promise.all(clips.map(async clip=>{
    const image=new Image();
    image.src=endpoint+'/'+clip+'?version='+versions[clip];
    await image.decode();
    if(![1536,2304].includes(image.naturalWidth) || image.naturalHeight!==192) throw Error('状态图集尺寸不符。');
    return [clip,image];
  }));
  if(current?.id!==id || sideJobId) return;
  stopStatePreview();
  stateVersions=versions;
  stateImages=Object.fromEntries(images);
  renderStateShowcase();
  restoreStateRange();
  get('states-status').textContent='已载入 '+clips.length+'/3 套状态图集。';
  get('character-save').hidden=clips.length!==3;
}
get('states-copy').addEventListener('click',async()=>{
  const field=get('states-prompt');
  try { await navigator.clipboard.writeText(field.value); }
  catch { field.focus(); field.select(); }
});
get('states-clip').addEventListener('change',()=>{stopStatePreview();restoreStateRange();});
const readStateFields=()=>Object.fromEntries(['first','last','fps'].map(name=>[name,get('states-'+name).value]));
for(const key of ['first','last','fps']) get('states-'+key).addEventListener('input',()=>{
  const fields=readStateFields();
  const changed=Object.keys(fields).some(name=>Number(fields[name])!==confirmedStateRange?.[name]);
  get('states-confirm').disabled=!changed;
  get('states-settings-status').textContent=changed?'设置尚未确认，当前播放不变。':`已应用：第 ${confirmedStateRange.first}–${confirmedStateRange.last} 帧 · ${confirmedStateRange.fps} FPS`;
});
get('states-settings').addEventListener('submit',event=>{
  event.preventDefault();
  const image=stateImages?.[get('states-clip').value];
  if(!image) return;
  const fields=readStateFields();
  if(Number(fields.first)>Number(fields.last)) {
    get('states-settings-status').textContent='起始帧不能大于结束帧。';
    return;
  }
  const playing=Boolean(stateTimer);
  stopStatePreview();
  const range=stateRange(image,fields);
  showStateRange(range,image);
  try {localStorage.setItem(stateRangeKey(),JSON.stringify(range));} catch {}
  get('character-save-status').textContent='有未保存修改。保存角色后，大厅和游戏才会更新。';
  renderStateShowcase();
  if(playing) get('states-play').click();
});
function renderStateShowcase() {
  const target=get('state-showcase-items');
  target.replaceChildren(...[['idle','待机'],['win','胜利'],['lose','失败']].map(([clip,name])=>{
    const item=document.createElement('figure');
    const label=document.createElement('figcaption');
    label.textContent=name;
    item.append(label);
    const image=stateImages?.[clip];
    if(!image) {item.append('等待图集');return item;}
    let saved;
    try {saved=JSON.parse(localStorage.getItem(stateRangeKey(clip)));} catch {}
    const {first,last,fps}=stateRange(image,saved ?? savedPlayback(clip));
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=192;
    canvas.setAttribute('aria-label',name+'动画');
    canvas.statePreview={image,first,last,fps};
    item.append(canvas);
    return item;
  }));
}
setInterval(()=>{
  if(document.hidden) return;
  const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
  for(const canvas of get('state-showcase-items').querySelectorAll('canvas')) {
    const {image,first,last,fps}=canvas.statePreview;
    const span=last-first;
    const tick=still || !span?0:Math.floor(performance.now()*fps/1000)%(2*span);
    const frame=first-1+Math.min(tick,2*span-tick);
    if(canvas.displayedFrame===frame) continue;
    canvas.displayedFrame=frame;
    const context=canvas.getContext('2d');
    context.clearRect(0,0,192,192);
    context.drawImage(image,frame*192,0,192,192,0,0,192,192);
  }
},33);
get('states-play').addEventListener('click',()=>{
  if(stateTimer) return stopStatePreview();
  const image=stateImages?.[get('states-clip').value];
  if(!image) return;
  const {first,last,fps}=stateRange(image,confirmedStateRange);
  const count=last-first+1;
  let frame=0;
  drawState(first-1);
  if(count===1) return;
  get('states-play').textContent='暂停';
  stateTimer=setInterval(()=>{
    frame=(frame+1)%(2*count-2);
    drawState(first-1+(frame<count?frame:2*count-2-frame));
  },1000/fps);
});

get('states-import').addEventListener('change',async event=>{
  const file=event.target.files[0];
  event.target.value='';
  const id=current?.id;
  const clip=get('states-clip').value;
  if(!file || !id) return;
  const url=URL.createObjectURL(file);
  try {
    const image=new Image();
    image.src=url;
    await image.decode();
    if(file.type!=='image/png' || image.naturalWidth!==2304 || image.naturalHeight!==192) throw Error('需要 2304×192 的 12 帧 PNG。');
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=192;
    const context=canvas.getContext('2d');
    for(let frame=0;frame<12;frame++) {
      context.clearRect(0,0,192,192);
      context.drawImage(image,frame*192,0,192,192,0,0,192,192);
      const pixels=context.getImageData(0,0,192,192).data;
      let opaque=false;
      for(let y=0;y<192;y++) for(let x=0;x<192;x++) {
        if(!pixels[(y*192+x)*4+3]) continue;
        opaque=true;
        if(x===0 || x===191 || y===0 || y===191) throw Error('第 '+(frame+1)+' 帧边缘不透明，可能有底色或裁切。');
      }
      if(!opaque) throw Error('第 '+(frame+1)+' 帧为空。');
    }
    await request('/api/jobs/'+id+'/states/'+clip,{method:'PUT',body:file});
    if(current?.id===id && !sideJobId) {
      stopStatePreview();
      stateImages=null;
      await refreshStates(id);
    }
  } catch(error) { if(current?.id===id) get('states-status').textContent=error.message; }
  finally { URL.revokeObjectURL(url); }
});

get('character-save-form').addEventListener('submit',async event=>{
  event.preventDefault();
  const id=current?.id;
  const taskId=modelPlayback?.taskId;
  if(!id || !taskId) return;
  const button=event.submitter;
  button.disabled=true;
  try {
    const statePlayback=Object.fromEntries(['idle','win','lose'].map(clip=>{
      let saved;
      try {saved=JSON.parse(localStorage.getItem(stateRangeKey(clip)));} catch {}
      return [clip,{...stateRange(stateImages[clip],saved ?? savedPlayback(clip)),version:stateVersions[clip]}];
    }));
    const {character}=await request('/api/jobs/'+id+'/model/playback',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:get('character-name').value,taskId,statePlayback,walkStopFrame:Number(savedGrassStopFrame)})});
    if(current?.id===id) get('character-save-status').textContent='已保存「'+character.name+'」。';
  } catch(error) { if(current?.id===id) get('character-save-status').textContent=error.message; }
  finally { button.disabled=false; }
});

function showModelRequest(job) {
  get('walk-prompt').value=`任务：用本机 Blender 将 Tripo 精模转为八向像素走路与奔跑。
任务编号：${job.taskId}
参考版本：${job.referenceVersion}
循环验收：走路和奔跑各自从原骨架动作选取完整周期，以同一解剖侧脚触地作为相位零点，八个视角共用同一组采样时刻。按 [起点, 终点) 等距取 16 帧，第 16 帧应是第 1 帧之前的一个正常采样间隔，不复制第 1 帧。验证虚拟终点与起点在移除周期根位移后，骨盆、支撑脚、手臂和尾巴的姿态及速度连续；固定水平根位置，保留自然上下起伏。走跑互切单独验收：用同侧触地及同一归一化步态相位切换，保留已有播放相位；若两动作的姿态仍有明显差异，报告需混合过渡，不能假定两套图集的首尾天然相接。
FBX 绝对路径：${job.model}
输出目录绝对路径：${job.directory}
先读取 FBX 及同目录贴图，检查骨架及 walk、run 动作；缺少任何一项就停止报告，不替换模型、不伪造动作。
从工作区的 tripo-pixel-render.py 与 tripo-outline-bold-trial/illustration-trial.blend 如该工程存在就参考已确认的加粗线版，否则使用下列参数：平涂硬边色阶，外线 4.4、内部线 1.6（768 像素渲染基准）。沿用贴图、材质和细轮廓；统一镜头俯角、缩放、脚底基准和构图。生成走路及奔跑各八向，顺序为正、左前、左、左后、背、右后、右、右前。每方向独立旋转视角，不镜像。每向采样动作完整循环的 16 帧，不重复收尾帧；用统一构图降到每格 192×192，不按外框逐帧裁剪。先试渲正面确认朝向和线条，再批量渲染。
输出 walk-atlas.png 与 run-atlas.png，各八行十六列、3072×1536、透明 PNG，并保留单帧和可编辑 Blender 工程。预览建议 20 fps 起测，按原动画时长调整，不把采样加倍当成动作加速。检查非空、未裁切、方向、循环及线条闪烁。通过后最后写入 ${job.manifest}，内容 ${JSON.stringify({taskId:job.taskId,referenceVersion:job.referenceVersion})}。未通过则记录原因，不写清单，不覆盖原模型和旧图集。`;
  get('walk-request').hidden=false;
  get('walk-copy').hidden=false;
  get('walk-status').textContent='文件夹已保存。复制请求到本地 Codex 执行。';
}

get('model-folder').addEventListener('change',event=>{
  get('walk-create').disabled=!event.target.files.length;
});
get('walk-create').addEventListener('click',async()=>{
  const id=current?.id;
  if(!id) return;
  const control=get('walk-create');
  const input=get('model-folder');
  const files=[...input.files].filter(file=>/\.(fbx|png|jpe?g|webp|tga)$/i.test(file.name));
  const models=files.filter(file=>/\.fbx$/i.test(file.name));
  if(models.length!==1) {get('walk-status').textContent='请选择只含一个 FBX 的完整导出文件夹。';return;}
  control.disabled=input.disabled=true;
  try {
    const route='/api/jobs/'+id+'/model';
    const {version}=await request(route,{method:'POST'});
    let job;
    for(const file of [...files.filter(file=>file!==models[0]),models[0]]) {
      get('walk-status').textContent='正在保存：'+file.name;
      job=await request(route+'/'+version+'?file='+encodeURIComponent(file.webkitRelativePath||file.name),{method:'PUT',body:file});
    }
    if(current?.id!==id || sideJobId) return;
    showModelRequest(job);
  } catch(error) { get('walk-status').textContent=error.message; }
  finally {input.disabled=false;control.disabled=!input.files.length;}
});
get('walk-copy').addEventListener('click',async()=>{
  const field=get('walk-prompt');
  try { await navigator.clipboard.writeText(field.value); }
  catch { field.focus(); field.select(); }
});
get('walk-direction').replaceChildren(...eightViews.map(([label],index)=>new Option(label,index)));
get('walk-direction').addEventListener('change',drawWalk);
get('walk-frame').addEventListener('input',()=>{stopWalk();drawWalk();});
function walkInterval() {
  return 1000/Math.max(4,Math.min(20,Number(get('walk-fps').value)||10));
}
get('walk-fps').addEventListener('change',()=>{
  get('walk-fps').value=Math.round(1000/walkInterval());
  try { localStorage.setItem('walk-fps:'+get('walk-panel').dataset.parent,get('walk-fps').value); } catch {}
  if(walkTimer) {
    stopWalk();
    get('walk-play').click();
  }
});
get('walk-play').addEventListener('click',()=>{
  if(walkTimer) return stopWalk();
  get('walk-play').textContent='暂停';
  walkTimer=setInterval(()=>{
    const frame=get('walk-frame');
    frame.value=(Number(frame.value)+1)%(modelPlayback?16:8);
    drawWalk();
  },walkInterval());
});

const stageNav=get('stage-nav');
function syncStageNav() {
  for(const button of stageNav.querySelectorAll('[data-stage]')) button.disabled=get(button.dataset.stage).hidden;
}
stageNav.addEventListener('click',event=>{
  const button=event.target.closest('[data-stage]');
  if(button && !button.disabled) get(button.dataset.stage).scrollIntoView({block:'start'});
});
for(const button of stageNav.querySelectorAll('[data-stage]')) {
  new MutationObserver(syncStageNav).observe(get(button.dataset.stage),{attributes:true,attributeFilter:['hidden']});
}
syncStageNav();
if(sameServer) initialize();
else {
  get('create').disabled=true;
  status('请在工作区运行 node character-server.cjs，再打开 http://127.0.0.1:8767/。直接打开文件无法接收结果。');
}
