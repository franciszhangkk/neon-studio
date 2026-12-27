'use strict';
const bus=new BroadcastChannel('neon-admission-probe');
bus.onmessage=({data})=>{
  if(data?.type==='state') document.querySelector('#state').textContent=JSON.stringify(data,null,2);
};
for(const button of document.querySelectorAll('button[data-action]')) {
  button.onclick=()=>bus.postMessage({type:'action',action:button.dataset.action});
}
bus.postMessage({type:'action',action:'state'});
