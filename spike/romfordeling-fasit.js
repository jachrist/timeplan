// Forprøve: sammenligner fordelRom() i loser-spike.js med alle mulige romfordelinger.
// Venter 0 feil for «ingen åpne» og «åpen per type», og feil for «åpen per rom».
const s=require('fs').readFileSync(require('path').join(__dirname,'loser-spike.js'),'utf8');
const f=s.slice(s.indexOf('function fordelRom'),s.indexOf('/** Laveste'));
const fordel=new Function("const VANLIG='vanlig';"+f+";return fordelRom")();
const ok=(g,r)=>r.kap>=g.antall&&(r.type===g.type||(g.type==='vanlig'&&r.apen));
const alle=(g,r)=>{let b=Infinity;const go=(i,br,c)=>{if(i===g.length){b=Math.min(b,c);return;}r.forEach((x,j)=>{if(!(br>>j&1)&&ok(g[i],x))go(i+1,br|1<<j,c+x.kap)})};go(0,0,0);return b};
const R=n=>Math.floor(Math.random()*n),T=['vanlig','gym','lab'];for(const modus of ['ingen åpne','åpen per type','åpen per rom']){let plass=0,kost=0,mulig=0,eks=null,N=50000;
for(let n=0;n<N;n++){const g=Array.from({length:1+R(5)},()=>({antall:1+R(6),type:T[R(3)]}));const at={gym:R(2)===1,lab:R(2)===1};
const r=Array.from({length:g.length+R(3)},()=>{const type=T[R(3)];return{kap:2+R(7),type,apen:type!=='vanlig'&&(modus==='åpen per rom'?R(2)===1:modus==='åpen per type'&&at[type])}}).sort((a,b)=>a.kap-b.kap);
const u=fordel(g,r),c=u.every(Boolean)?u.reduce((s,x)=>s+x.kap,0):Infinity,b=alle(g,r);if(b<Infinity)mulig++;
if(b<Infinity&&c===Infinity)plass++;else if(b!==c)kost++;if(b!==c&&(!eks||g.length<eks.g.length))eks={g,r,b,c}}
console.log(modus,{mulig,ikkePlass:plass,dyrere:kost},JSON.stringify(eks))}
