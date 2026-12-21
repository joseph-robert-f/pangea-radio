import {useEffect,useState} from 'react';
import {loadArrangement,peekArrangement} from './profiles.js';

// Key the result to the weather, never to completion order. A switch between
// cities in the same family uses the same music data with a new city signature.
export function useArrangement(id,load=loadArrangement,peek=peekArrangement) {
  const [result,setResult]=useState(null);
  const [attempt,retry]=useState(0);
  const cached=peek(id);
  useEffect(()=>{
    if(!id||cached) return;
    let current=true;
    load(id).then(
      data=>{if(current)setResult({id,data});},
      ()=>{if(current)setResult({id,failed:true});}
    );
    return ()=>{current=false;};
  },[id,attempt,cached,load]);
  const active=result?.id===id?result:null;
  return {data:cached||active?.data,failed:!cached&&active?.failed,
    retry:()=>{setResult(null);retry(n=>n+1);}};
}
