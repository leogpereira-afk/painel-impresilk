// Gera uma demonstração portátil sem servidor, dados reais ou permissões externas.
// Uso na raiz do projeto: node scripts/previa-marketing.mjs
import {build} from 'vite';
import {mkdir,writeFile} from 'node:fs/promises';
const gerado=await build({
 configFile:'./vite.review.config.js',mode:'review',base:'./',publicDir:false,
 plugins:[{name:'entrada-marketing',transformIndexHtml:{order:'pre',handler:html=>html.replace('/src/review/preview.jsx','/src/review/marketing-local.jsx')}}],
 build:{write:false,modulePreload:false,assetsInlineLimit:1600000,cssCodeSplit:false,
  rollupOptions:{output:{inlineDynamicImports:true}}},
});
const itens=gerado.output;
const js=itens.find(x=>x.type==='chunk'&&x.isEntry).code;
const css=itens.find(x=>x.fileName.endsWith('.css')).source;
const html=itens.find(x=>x.fileName.endsWith('.html')).source
 .replace(/<script type="module"[^>]*><\/script>/,'')
 .replace(/<link rel="stylesheet"[^>]*>/,()=>'<style>'+css+'</style>')
 .replace(/connect-src[^"]+/,"connect-src 'none'; font-src data:; frame-src blob:; form-action 'none'; object-src 'none'; base-uri 'none'")
 .replace('Revisão local · Painel Impresilk','Marketing 2027 · Impresilk · Simulação')
 .replace('</body>',()=>'<script type="module">'+js.replace(/<\/script/gi,'<\\/script')+'</script></body>');
if(html.includes('<script type="module" crossorigin src=')||!html.includes("connect-src 'none'"))throw Error('A prévia deve ser autônoma.');
await mkdir('dist-review',{recursive:true});
await writeFile('dist-review/Impresilk-Marketing-2027-Previa.html',html);
