import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {Children,createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
import {stations} from '../src/discovery.js';
import {hitStations,mapPoint} from '../src/stations.js';
import {labelPosition,overLabel} from '../src/map-label.js';

const rio=stations.find(p=>p.name==='Rio de Janeiro');
const manaus=stations.find(p=>p.name==='Manaus');
const points=stations.map(mapPoint);
const map={left:29,top:350,width:328,height:328/1.73};
const anchor=mapPoint(rio);

test('Rio’s old phone label blocks hover, presses and clicks even if focus moves it',async t=>{
  // Capture the real JSX handlers without a browser or a listening port.
  const vite=await createServer({
    configFile:false,root:fileURLToPath(new URL('../',import.meta.url)),
    server:{middlewareMode:true,watch:null,hmr:false,ws:false},
    optimizeDeps:{noDiscovery:true,include:[]},esbuild:{jsx:'automatic'}
  });
  t.after(()=>vite.close());
  const {default:PixelMap}=await vite.ssrLoadModule('/src/PixelMap.jsx');
  const tuned=[];
  let field,label;
  function Probe() {
    const view=PixelMap({places:[rio,manaus],active:rio,records:{},onTune:p=>tuned.push(p)});
    field=Children.toArray(view.props.children).find(el=>el.props.role==='listbox').props;
    label=Children.toArray(field.children).find(el=>el.props.className==='map-tag').props.ref;
    return null;
  }
  renderToStaticMarkup(createElement(Probe));
  const x=anchor.x*map.width, y=anchor.y*map.height-16-13.5;
  assert.equal(hitStations(stations,map.width,map.height,x,y)[0],manaus);
  const clientX=map.left+x,clientY=map.top+y;
  const box={left:clientX-50,right:clientX+50,top:clientY-13.5,bottom:clientY+13.5};
  let reads=0;
  const currentTarget={getBoundingClientRect:()=>{reads++;return map;}};
  for(const pointerType of ['mouse','touch','pen']) {
    const e={clientX,clientY,currentTarget,pointerType,nativeEvent:{pointerType}};
    label.current={getBoundingClientRect:()=>box};
    field.onPointerMove(e);
    field.onClick(e);
    field.onPointerDown(e);
    label.current=null;
    field.onClick(e);
    assert.equal(reads,0);
    assert.deepEqual(tuned,[]);
    field.onPointerDown(e);
    field.onClick(e);
    assert.deepEqual(tuned.splice(0),[manaus]);
    reads=0;
  }
  field.onKeyDown({key:'Enter',preventDefault(){}});
  assert.deepEqual(tuned,[rio]);
});

test('Rio’s repositioned label leaves the dots visible and shields its full area',()=>{
  const size={width:102,height:24};
  const {left,top}=labelPosition(anchor,points,map,size);
  const right=left+size.width,bottom=top+size.height;
  const label={getBoundingClientRect:()=>({left,top,right,bottom})};
  for(const clientX of [left,(left+right)/2,right]) {
    for(const clientY of [top,(top+bottom)/2,bottom]) {
      assert.ok(overLabel({clientX,clientY},label));
    }
  }
  for(const point of points) {
    assert.ok(!overLabel({clientX:point.x*map.width,clientY:point.y*map.height},label));
  }
});

test('labels remain within the map and clear of their own dot at each size',()=>{
  for(const [width,height,w,h] of [[255,150,114,22],[328,190,102,24],[714,320,150,30]]) {
    for(const point of points) {
      const {left,top}=labelPosition(point,points,{width,height},{width:w,height:h});
      assert.ok(left>=0 && top>=0 && left+w<=width && top+h<=height);
      const x=point.x*width,y=point.y*height;
      assert.ok(Math.max(left-x,x-left-w,top-y,y-top-h)>=8);
    }
  }
});
