// Sitedeki makine modellerini (parça, malzeme) bazında Blender'a aktarır: model.json.gz + logo.png
const {chromium}=require('playwright'),http=require('http'),fs=require('fs'),path=require('path');
const C=__dirname,K=path.join(C,'../../public');
const T={'.js':'text/javascript','.html':'text/html','.css':'text/css','.webp':'image/webp'};
const s=http.createServer((q,r)=>{const u=decodeURIComponent(q.url.split('?')[0]);if(u==='/bos'){r.setHeader('content-type','text/html');return r.end('<script type="importmap">{"imports":{"three":"/vendor/three/three.module.min.js","three/addons/":"/vendor/three/addons/"}}</script>')}
const f=path.join(K,u);if(!f.startsWith(K)||!fs.existsSync(f)){r.statusCode=404;return r.end()}r.setHeader('content-type',T[path.extname(f)]||'application/octet-stream');fs.createReadStream(f).pipe(r)}).listen(5123);
(async()=>{const b=await chromium.launch(),p=await b.newPage();p.on('pageerror',e=>console.log(e.message));await p.goto('http://localhost:5123/bos');
const d=await p.evaluate(async()=>{const m=await import('/js/makineler.js'),{M}=m;const b64=f=>{const u=new Uint8Array(f.buffer,f.byteOffset,f.byteLength);let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(s)};
const cik=(g)=>[...g.ag].map(([k,l])=>{const[pa,t]=k.split(':').map(Number);const a=n=>{const x=l.map(q=>q.attributes[n]);if(x.some(q=>!q))return null;const o=new Float32Array(x.reduce((s,q)=>s+q.array.length,0));let i=0;for(const q of x){o.set(q.array,i);i+=q.array.length}return b64(o)};return{parca:pa,ton:t,konum:a('position'),normal:a('normal'),kenar:a('kenar'),uv:a('uv')}});
const ek=m.ekskavator(),da=m.damperli();const pozlar={};
// y ekseni yukarı, metre; r: kova pimi uzaklığı, y: yüksekliği
for(const[ad,a]of Object.entries({kazi:[0,6.6,1.1,-.75,1],kaldir:[0,6.5,2.35,-1.0,1],dok:[0,7.2,4.6,-.1,.6]}))pozlar[ad]=m.ekskavatorPoz(M.id(),...a);
const k=document.createElement('canvas');k.width=2048;k.height=296;const c=k.getContext('2d');c.font='800 250px Arial';c.textBaseline='middle';const w=c.measureText('hafriyatcim').width,v=c.measureText('.com').width,s=2000/(w+v);c.translate(1024,148);c.scale(s,1);c.fillStyle='#fff';c.fillText('hafriyatcim.com',-(w+v)/2,0);
return{ekskavator:cik(ek),damperli:cik(da),pozlar,kamyonPoz:m.damperliPoz(M.id(),.55,0),logo:k.toDataURL('image/png').split(',')[1]}});
fs.writeFileSync(C+'/logo.png',Buffer.from(d.logo,'base64'));delete d.logo;fs.writeFileSync(C+'/model.json.gz',require('zlib').gzipSync(JSON.stringify(d),{level:9}));console.log(d.ekskavator.map(x=>x.parca+':'+x.ton).join(' '),'|',d.damperli.map(x=>x.parca+':'+x.ton).join(' '));await b.close();s.close()})();
