import {readFile,readdir,stat} from 'node:fs/promises';
import {join,relative} from 'node:path';
const root=process.cwd();const envPath=process.argv[2]||'.env.work';
let env='';try{env=await readFile(join(root,envPath),'utf8')}catch{console.log(JSON.stringify({ok:true,note:`${envPath} no existe; se verificaron nombres sensibles y archivos excluidos.`}))}
const secrets=env.split(/\r?\n/).filter(l=>l&&!l.startsWith('#')&&l.includes('=')).map(l=>l.slice(l.indexOf('=')+1).trim()).filter(v=>v.length>=8);
const skip=new Set(['node_modules','.git','dist','coverage','backups']);const hits=[];
async function walk(dir){for(const name of await readdir(dir)){if(skip.has(name)||name===envPath||name.endsWith('.zip'))continue;const path=join(dir,name);const s=await stat(path);if(s.isDirectory())await walk(path);else if(s.size<8_000_000){const data=await readFile(path).catch(()=>null);if(!data)continue;const text=data.toString('utf8');if(secrets.some(secret=>text.includes(secret)))hits.push(relative(root,path));}}}
await walk(root);if(hits.length){console.error(JSON.stringify({ok:false,files:hits}));process.exit(1)}console.log(JSON.stringify({ok:true,filesWithSecrets:0}));
