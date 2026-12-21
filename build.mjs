import { readFileSync as read, writeFileSync as write } from 'node:fs';
const src=f=>read(new URL('./src/'+f,import.meta.url),'utf8');
const html=src('index.html').replace('/*__STYLE__*/',()=>src('style.css'))
  .replace('/*__CORE__*/',()=>src('core.js')).replace('/*__KEY_CORE__*/',()=>src('key-review.js'))
  .replace('/*__KEY_UI__*/',()=>src('key-panel.js')).replace('/*__UI__*/',()=>src('ui.js'));
write(new URL('./Gridmend.html',import.meta.url),html);

