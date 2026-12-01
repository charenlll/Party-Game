const select = selector => document.querySelector(selector);
const labels = {
  front:'正面',front_left:'左前',left:'左',back_left:'左后',
  back:'背面',back_right:'右后',right:'右',front_right:'右前'
};
const demo = new URLSearchParams(location.search).has('demo');
const direction = select('#direction');
for (const [key,label] of Object.entries(labels)) direction.add(new Option(label,key));

function sample(container,label,element) {
  const figure = document.createElement('figure');
  const caption = document.createElement('figcaption');
  caption.textContent = label;
  figure.append(element,caption);
  container.append(figure);
}

let animations = [];
function animation(container,label,asset) {
  if (!asset) return;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = asset.frameSize;
  canvas.setAttribute('aria-label',label);
  sample(container,label,canvas);
  const image = new Image();
  image.src = asset.url;
  animations.push({asset,image,context:canvas.getContext('2d')});
}

function draw(now) {
  for (const {asset,image,context} of animations) {
    if (!image.naturalWidth) continue;
    const {frameSize:s, frameCount, directions, durationMs, fps, mode} = asset;
    const first = (asset.first ?? 1)-1;
    const count = (asset.last ?? frameCount)-first;
    const tick = Math.floor(now/(durationMs ? durationMs/frameCount : 1000/fps));
    const cycle = Math.max(1,count*2-2);
    const phase = tick%cycle;
    const frame = mode==='pingpong' ? Math.min(phase,cycle-phase) : tick%(count+(mode==='once'?4:0));
    const row = Math.max(0,directions?.indexOf(direction.value) ?? 0);
    context.clearRect(0,0,s,s);
    context.drawImage(image,(first+Math.min(frame,count-1))*s,row*s,s,s,0,0,s,s);
  }
  requestAnimationFrame(draw);
}
requestAnimationFrame(draw);

function preview(character) {
  const {portrait,views,motion,states} = character.resources;
  select('#title').textContent = demo ? '角色制作演示' : character.name;
  select('#status').textContent = demo ? '用绯川体验各阶段的成果。生成、渲染和保存由本地工坊执行。' : '已保存角色资源预览';
  select('#portrait').src = portrait.url;
  for (const section of document.querySelectorAll('.samples')) section.replaceChildren();
  animations = [];
  for (const [key,label] of Object.entries(labels)) {
    if (!views?.[key]) continue;
    const image = new Image();
    image.alt = label;
    image.src = views[key].url;
    sample(select('#views .samples'),label,image);
  }
  animation(select('#motion .samples'),'走路',motion?.walk);
  animation(select('#motion .samples'),'奔跑',motion?.run);
  for (const [key,label] of Object.entries({idle:'待机',win:'胜利',lose:'失败'})) {
    animation(select('#states .samples'),label,states?.[key]);
  }
  select('#preview').hidden = false;
  select('.character-gallery').hidden = true;
}

async function load() {
  const response = await fetch('catalog.json');
  if (!response.ok) throw new Error();
  const {characters} = await response.json();
  if (demo && characters.length) return preview(characters[0]);
  select('#status').textContent = characters.length ? '点击角色查看资源。' : '暂无已发布角色。';
  for (const character of characters) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'button gallery-character';
    const art = document.createElement('span');
    art.className = 'gallery-character-art';
    const image = new Image();
    image.alt = '';
    image.src = character.resources.portrait.url;
    art.append(image);
    const name = document.createElement('strong');
    name.textContent = character.name;
    card.append(art,name);
    card.addEventListener('click',()=>preview(character));
    select('.character-gallery').append(card);
  }
}
load().catch(()=>{select('#status').textContent='角色库读取失败。';});
