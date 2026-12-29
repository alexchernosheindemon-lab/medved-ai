import test from 'node:test';
import assert from 'node:assert/strict';
import '../shapes.js';
const {scan,answer}=globalThis.medvedShapes;
function picture(shapes){
  const width=260,height=130,data=new Uint8ClampedArray(width*height*4).fill(255);
  for(const [cx,cy,r,kind,rgb] of shapes){
    for(let y=cy-r;y<=cy+r;y++)for(let x=cx-r;x<=cx+r;x++){
      if(kind==='circle'&&Math.hypot(x-cx,y-cy)>r+.45)continue;
      data.set(rgb,4*(y*width+x));
    }
  }
  return {width,height,data};
}
const a=[38,64,25,'circle',[255,0,0]],b=[132,64,25,'square',[0,0,255]];
test('count and describe each object once, in horizontal order',()=>{
  const list=scan(picture([b,a]));
  assert.deepEqual(list.map(x=>x.label),['красный круг','синий квадрат']);
  for(const question of ['Какого цвета фигуры на картинке и сколько их?','Перечисли все фигуры слева направо, укажи их цвет и общее число.']){
    assert.match(answer(question,list),/\*\*2\*\*/);
  }
  assert.equal(answer('Сколько красных фигур?',list),null);
});
test('different positions and repeated colors',()=>{
  const items=scan(picture([a,b,[214,31,17,'circle',[255,0,0]]]));
  assert.equal(items.length,3);
  assert.equal(items[2].label,'красный круг');
});
test('blank, overlapping or nonuniform artwork goes to vision',()=>{
  assert.equal(scan(picture([])),null);
  assert.equal(scan(picture([a,[65,70,22,'square',[0,0,255]]])),null);
  assert.equal(scan(picture([b,[132,64,12,'square',[255,255,255]]])),null);
});
