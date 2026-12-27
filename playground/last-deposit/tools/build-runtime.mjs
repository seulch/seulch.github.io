// The Pages site serves the committed file without a server-side build.
// Keep the title's module graph external so the renderer uses the same map,
// save validators, controls and vehicle definitions as the title screen.
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
import {readFile,writeFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';

const root=fileURLToPath(new URL('../',import.meta.url));
const common={absWorkingDir:root,write:false,bundle:true,format:'esm',target:'es2022',
  metafile:true,legalComments:'inline',charset:'utf8'};
const menu=await build({...common,entryPoints:['main.js'],external:['./game.js','./runtime.min.js']});
const source=Object.keys(menu.metafile.inputs).filter(id=>id.endsWith('.js')).map(id=>'./'+id);
const name='runtime.min.js';
const output=await build({...common,entryPoints:['game.js'],outfile:name,minify:true,
  external:[...source,'three','three/*','./vendor/*'],
  banner:{js:'// Generated from game.js by npm run build. Edit the source modules.'}});
const bytes=output.outputFiles[0].contents;
const file=new URL('../'+name,import.meta.url);
if(process.argv.includes('--check')){
  if(!Buffer.from(bytes).equals(await readFile(file)))throw Error('Stale browser bundle. Run npm run build.');
}else await writeFile(file,bytes);
console.log(Object.keys(output.metafile.inputs).length+' game modules, '+bytes.length+
  ' bytes, '+gzipSync(bytes).length+' bytes gzipped.');
