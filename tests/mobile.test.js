import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../index.html', import.meta.url),'utf8');
const ctx=vm.createContext({URL});
vm.runInContext(html.slice(html.indexOf('function esc('),html.indexOf("chat.addEventListener('click'")),ctx);
const input='| Тема | Краткое содержание | Источник |\n|---|---|---|\n| Наука | **Опыт** прошёл успешно | [Сайт](https://example.org/) |\n| Культура | Премьера | Редакция |';
test('each mobile row gets its own complete labels, content and links',()=>{
 const out=ctx.md(input);
 for(const label of ['Тема','Краткое содержание','Источник']){
   assert.equal(out.split('aria-hidden="true">'+label+'</span>').length-1,2);
   assert.ok(out.includes('<th scope="col">'+label+'</th>'));
 }
 assert.match(out,/<b>Опыт<\/b>/);
 assert.match(out,/<a href="https:\/\/example.org\//);
 assert.equal(out.match(/<td>/g).length,6);
});
test('partial generation, blank and extra headings, html escaping',()=>{
 for(let i=0;i<input.length;i++)ctx.md(input.slice(0,i));
 const out=ctx.md('| <img src=x> | |\n|---|---|\n| a | b | c |');
 assert.ok(!out.includes('<img'));assert.ok(out.includes('Столбец 2'));assert.ok(out.includes('Столбец 3'));
 assert.equal(ctx.md('Обычный ответ'),'<p>Обычный ответ</p>');
});
