// No browser, graphics driver, network or real storage. Exercise the game and
// replay code paths with inert drawing surfaces. Pixel/layout QA is separate.
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');
const noop = () => {}, empty = () => new Proxy({}, { get: (o, k) => k in o ? o[k] : noop });
const storage = new Map(), ids = {}, nodes = [];
let frame, clicks;
const context = empty();
context.createRadialGradient = context.createLinearGradient = empty;
context.measureText = () => ({width: 30});
context.getImageData = (x,y,w,h) => ({width:w, height:h, data: new Uint8ClampedArray(w*h*4)});
function element() {
  const classes = new Set(), children = [], parts = {};
  const obj = {toDataURL:()=>'data:image/jpeg;base64,AAAA', dataset:{}, style:{}, children, innerHTML:'', className:'',
    classList:{add:k=>classes.add(k), remove:k=>classes.delete(k), contains:k=>classes.has(k), toggle:noop},
    getContext:()=>context, clientWidth:390, clientHeight:310, setAttribute:noop,
    appendChild(n) { children.push(n); return n; },
    querySelector(k) { if(k==="#lvBig") return null; return parts[k] || (parts[k]=element()); },
    querySelectorAll:()=>[], addEventListener(k,fn){ if (k==='click') clicks=fn; }};
  nodes.push(obj);
  return obj;
}
const doc = {documentElement:element(), body:element(), createElement:element, addEventListener:noop,
  getElementById:k=>ids[k] || (ids[k]=element()), querySelectorAll:()=>[]};
const env = {document:doc, Image:class {}, Path2D:class {constructor(){return empty();}},
  window:{addEventListener:noop, removeEventListener:noop, matchMedia:()=>({matches:true})},
  localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)},
  performance, requestAnimationFrame:fn=>{frame=fn;},cancelAnimationFrame:noop, setInterval:noop, setTimeout:noop, clearTimeout:noop, clearInterval:noop,
  btoa, atob, console};
vm.createContext(env);
const root = path.join(__dirname,'..');
for (const [,f] of fs.readFileSync(path.join(root,'index.html'),'utf8').matchAll(/<script src="(js\/[^"]+)"/g)) {
  if (f !== 'js/main.js') vm.runInContext(fs.readFileSync(path.join(root,f),'utf8'),env,{filename:f});
}
const {Game:G,D,UI,Sim,RaceView} = env.RCM;
vm.runInContext('Math.random = RCM.U.rng(42).next; Object.assign(RCM.U.R, RCM.U.rng(27))',env);
UI.init();
const click = dataset => clicks({target:{closest:()=>({dataset,classList:{contains:()=>false}})}});
const html = () => ids.screen.innerHTML;
assert(html().includes('data-act="goNew"'));
assert(html().indexOf('data-act="goNew"') < html().indexOf('data-act="dailyOpen"'));
G.newGame({name:'Comet',c1:'#e8443a',c2:'#f0f0f0'});
UI.show('hq');
assert(/first-tip.*data-act="weekend"/s.test(html()));
click({act:'weekend'});
assert.equal(G.state.tutorial,1);
assert.equal(new Set(D.CLASSES.map(c=>c.vehicle)).size,17);
const eras = new Set();
for (const lang of ['de','en']) {
  env.RCM.I18N.setLang(lang);
  for (let ci=0; ci<17; ci++) {
    G.debugJump(ci);
    UI.show('hq');
    assert(html().includes('data-chapter="'+ci+'|#e8443a|#f0f0f0"'));
    const card=element();
    card.dataset.chapter=html().match(/data-chapter="([^"]+)"/)[1];
    UI.paintChapters({querySelectorAll:()=>[card]});
    eras.add(doc.documentElement.dataset.era);
    UI.show('season');
    click({act:'sub',s:'season',k:'ladder'});
    assert(html().includes('class-banner'));
  }
}
assert.equal(eras.size,6);
assert(G.load());
assert.equal(G.state.classIdx,16);
UI.show('title');
assert(html().indexOf('data-act="continue"') >= 0);
assert(html().indexOf('data-act="continue"') < html().indexOf('data-act="dailyOpen"'));
const last = cls => nodes.findLast(n=>n.className.split(' ').includes(cls));
for (const ci of [3,6,7,9,16]) {
  G.debugJump(ci);
  const seed=17, b=G.buildEntries({},seed);
  const race=Sim.create({classIdx:ci,track:b.track,laps:G.cls().laps,entries:Sim.gridOrder(b.entries,b.track,ci,seed),seed,weather:{type:'dry'}});
  storage.set('rcm_cam',ci===7||ci===16?'tilt':'top');
  const view=RaceView.start(element(), {race,onFinish:noop});
  assert(last('ctrl-head').innerHTML.includes('driver-mark'));
  assert(last('mine').innerHTML.includes('driver-mark'));
  let tm=0;
  const advance=()=>frame(tm+=50);
  for(let i=0;i<110;i++) advance();
  const skip=last('race-speed').children[4];
  skip.onclick(); skip.onclick(); advance();
  assert(race.done);
  for(const ev of race.events.filter(e=>e.type==='pass')) {
    assert([-1,1].includes(ev.side));
    assert(race.cars.some(c=>c.id===ev.by));
  }
  const before=JSON.stringify(race.results());
  if(race.results().some(r=>r.isPlayer&&!r.dnf)) assert(last('race-banner').children.length);
  assert.equal(race._life.photos,0);
  if(race.results().some(r=>r.isPlayer&&!r.dnf)){
    const count=env.RCM.RaceLife.album().length;
    last('finish-save').onclick();
    assert.equal(env.RCM.RaceLife.album().length,count+1);
  }
  last('race-hl-btn').onclick();
  for(let i=0;i<800&&!race._life.hl.done;i++) advance();
  assert(race._life.hl.done);
  assert.equal(JSON.stringify(race.results()),before);
  view.stop();
}
// Capture scheduling calls without an audio device.
const pans=[], gains=[], pitches=[];
function audioNode(){
  const n=empty();
  for(const k of ['gain','frequency','delayTime','Q','detune','pan']) n[k]=empty();
  n.gain.setTargetAtTime=v=>gains.push(v);
  n.pan.setValueAtTime=n.pan.linearRampToValueAtTime=v=>pans.push(v);
  n.frequency.setValueAtTime=v=>pitches.push(v);
  return n;
}
env.window.AudioContext=class {
  constructor(){
    Object.assign(this,{currentTime:1,sampleRate:8000,state:'running',createPeriodicWave:noop,
      createBuffer:()=>({getChannelData:()=>new Float32Array(12000),duration:1.5})});
    for(const k of ['Gain','DynamicsCompressor','BiquadFilter','Delay','BufferSource','Oscillator','StereoPanner']) this['create'+k]=audioNode;
  }
};
const audio=env.RCM.Audio;
audio.init();
audio.radioOpen(true); audio.radioOpen(false);
assert.deepEqual(gains.slice(-2),[0.065,0.2]);
audio.passBy(-1,180);
assert(pans[0]>0 && pans[1]<0);
for(const [ci,song] of [[0,'race_early'],[9,'race'],[16,'race_future']]){
  pitches.length=0;
  audio.playMusic(song,ci);
  assert(pitches.length>=3 && pitches.every(Number.isFinite));
  audio.stopMusic();
}
console.log('Audio scheduling, 17 classes, 6 palettes, DE/EN, save/load, finish and replay restoration: NO ERRORS');
