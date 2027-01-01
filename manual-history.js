/* A bounded in-memory command history for changes to the current flag. */
function createManualHistory(limit=40){
 let past=[],future=[],current=null;
 const capture=(model,selected)=>({data:JSON.stringify(model),selected});
 const restore=snapshot=>snapshot?{manual:JSON.parse(snapshot.data),selected:snapshot.selected}:null;
 return {
  reset(model,selected){past=[];future=[];current=capture(model,selected);},
  select(selected){if(current)current={...current,selected};},
  commit(model,selected){
   const next=capture(model,selected);
   if(current?.data===next.data){current=next;return false;}
   if(current){past.push(current);if(past.length>limit)past.shift();}
   current=next;future=[];return true;
  },
  undo(){if(!past.length)return null;future.push(current);current=past.pop();return restore(current);},
  redo(){if(!future.length)return null;past.push(current);current=future.pop();return restore(current);},
  get canUndo(){return past.length>0;},
  get canRedo(){return future.length>0;}
 };
}
