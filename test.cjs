const fs=require('fs'),assert=require('assert')
let noop=()=>{},mock=new Proxy({createLinearGradient:()=>({addColorStop:noop})},{get:(o,k)=>o[k]||noop})
let els={},document={createElement:()=>({getContext:()=>mock}),getElementById:id=>els[id]??={getContext:()=>mock}},matchMedia=()=>({matches:true})
eval(fs.readFileSync('Digits.html','utf8').split('<script>')[1].split('</script>')[0]+ `
console.log(errors,index,$('num').textContent,$('score').textContent)
assert.equal(errors.length,8)
assert.equal(checkpoints.length,46)
assert.deepStrictEqual(checkpoints[45],U)
$('run').onclick();assert.equal(epoch,0);$('run').onclick();assert.equal(interval,null)
for(let n=0;n<=45;n++){$('seek').oninput({target:{value:n}});assert.equal(epoch,n)}
$('heat').getBoundingClientRect=()=>({width:900,height:200,left:0,top:0})
$('heat').onpointerdown({clientX:140,clientY:70});assert.equal(unit,2);assert.equal(digit,3)
assert.equal(+$('weight').textContent,+U[2][3].toFixed(5))

assert.equal(prediction,-1)
const history=$('history')
history.children=[]
history.prepend=function(n){this.children.unshift(n);n.remove=()=>this.children.pop()}
Object.defineProperties(history,{childElementCount:{get(){return this.children.length}},lastElementChild:{get(){return this.children.at(-1)}}})
document.createElement=()=>({getContext:()=>mock,append(...nodes){this.children=nodes;this.firstElementChild=nodes[0];this.lastElementChild=nodes.at(-1)}})
const pixels=new Uint8Array(320*320*4)
for(let y=40;y<270;y++)for(let x=140;x<174;x++)pixels[4*(320*y+x)+3]=255
mock.getImageData=()=>({data:pixels})
pad.setPointerCapture=noop;pad.getBoundingClientRect=()=>({left:0,top:0,width:320,height:320})
for(let i=0;i<7;i++){
 for(let j=0;j<2;j++){pad.onpointerdown({button:0,clientX:150,clientY:60});pad.onpointerup()}
 assert.equal(history.childElementCount,Math.min(i+1,5))
 assert.equal(history.children[0].lastElementChild.textContent,prediction)
 document.onkeydown({key:'c'})
 assert.equal(prediction,-1)
}
play.onclick();assert(timer!==null);play.onclick();assert.equal(timer,null)
play.onclick();$('clear').onclick();assert.equal(timer,null)

for(let i=0;i<8;i++){$('wrong').onclick();assert.notEqual($('num').textContent,model.labels[errors[i]])}
$('clear').onclick();assert.equal($('num').textContent,'–')
$('next').onclick();frameTest()
function frameTest(){globalThis.requestAnimationFrame=noop;frame(100)}
fs.writeFileSync('pred.json',JSON.stringify(model.samples.map((_,i)=>infer(sample(i))[3])))
`)
