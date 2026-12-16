(function(){"use strict";
const head=document.querySelector('.appHeader'),line=document.getElementById('compactLineups'),dock=document.querySelector('.bottom'),more=document.getElementById('moreActions');
if(!head||!line||!dock||!more)return;
line.addEventListener('click',()=>{const open=head.classList.toggle('lineupsExpanded');line.setAttribute('aria-expanded',String(open));line.textContent=open?'Aufstellung ausblenden ▴':'Aufstellung anzeigen ▾';});
more.addEventListener('click',()=>{const open=dock.classList.toggle('expanded');more.setAttribute('aria-expanded',String(open));more.textContent=open?'Weniger ×':'Mehr ⋯';});
const tabs=document.querySelector('.tabs');
if(tabs){
  const measure=()=>{
    document.documentElement.style.setProperty('--action-dock-height',`${dock.offsetHeight}px`);
    document.documentElement.style.setProperty('--view-dock-height',`${tabs.offsetHeight}px`);
    document.documentElement.style.setProperty('--game-header-height',`${head.offsetHeight}px`);
  };
  measure();
  if(typeof ResizeObserver==='function'){
    const observer=new ResizeObserver(measure);
    observer.observe(dock);
    observer.observe(tabs);
    observer.observe(head);
  }else{
    window.addEventListener('resize',measure);
    more.addEventListener('click',measure);
  }
}
})();
