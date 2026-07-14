import { invoke } from "@tauri-apps/api/core";

const CATEGORIES = ["Editor & UI","GameObjects & Components","Scripting (C#)","Physics","UI System","Assets & Project Setup","Shortcuts & Productivity","Gotchas","Other"];

// Offline fallback categorizer (used if no API key or AI call fails)
const KEYWORDS = {
  "Scripting (C#)": ["script","c#","code","function","method","void","class","variable","getcomponent","debug.log","coroutine","serialize","update()","start()"],
  "Physics": ["rigidbody","collider","gravity","mass","force","velocity","collision","trigger","kinematic","physics","addforce","raycast"],
  "UI System": ["canvas","button","panel","anchor","layout group","tmp","textmeshpro","slider","toggle","dropdown","rect transform"],
  "GameObjects & Components": ["gameobject","component","transform","prefab","instantiate","hierarchy","parent","child","add component","tag","layer"],
  "Editor & UI": ["inspector","scene view","gizmo","toolbar","snap","viewport","play mode","dock","handle"],
  "Assets & Project Setup": ["import","asset","package","material","texture","sprite","folder","shader","model","fbx","package manager"],
  "Shortcuts & Productivity": ["shortcut","ctrl","cmd","hotkey","press f","alt+","shift+"],
  "Gotchas": ["error","bug","careful","warning","avoid","mistake","crash","gotcha","broke","null reference"]
};
function autoCategory(note){
  const t=(note||'').toLowerCase(); let best=null,bs=0;
  for(const [cat,words] of Object.entries(KEYWORDS)){let s=0;for(const w of words){if(t.includes(w))s++;}if(s>bs){bs=s;best=cat;}}
  return best||"Other";
}
function makeSummary(note){const f=(note||'').split('\n')[0].trim();return f.length>70?f.slice(0,70)+'…':f;}

let entries=[], selectedVideo="all", searchQuery="", settings={apiKey:"",model:"claude-haiku-4-5-20251001"};

function escapeHtml(s){return (s||"").replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}

async function loadAll(){
  try{ entries = await invoke("load_entries"); }catch(e){ entries=[]; }
  try{ settings = await invoke("load_settings"); }catch(e){}
  render();
}
async function saveEntries(){ try{ await invoke("save_entries",{entries}); }catch(e){ setStatus("Could not save.",true);} }

function setStatus(msg,err){const el=document.getElementById('statusMsg');el.textContent=msg||'';el.className='status'+(err?' error':'');if(msg)setTimeout(()=>{if(el.textContent===msg)el.textContent='';},3500);}

function uniqueVideos(){return Array.from(new Set(entries.map(e=>e.video))).sort();}
function renderVideoList(){
  const list=document.getElementById('videoList');const vids=uniqueVideos();
  let h=`<div class="video-item ${selectedVideo==='all'?'active':''}" data-v="all"><span>All videos</span><span class="vcount">${entries.length}</span></div>`;
  vids.forEach(v=>{const c=entries.filter(e=>e.video===v).length;h+=`<div class="video-item ${selectedVideo===v?'active':''}" data-v="${escapeHtml(v)}"><span>${escapeHtml(v)}</span><span class="vcount">${c}</span></div>`;});
  list.innerHTML=h;
  list.querySelectorAll('.video-item').forEach(i=>i.onclick=()=>{selectedVideo=i.getAttribute('data-v');render();});
  document.getElementById('videoOptions').innerHTML=vids.map(v=>`<option value="${escapeHtml(v)}">`).join('');
}
function visibleEntries(){
  let list=entries;
  if(selectedVideo!=='all')list=list.filter(e=>e.video===selectedVideo);
  if(searchQuery.trim()){const q=searchQuery.toLowerCase();list=list.filter(e=>(e.summary||'').toLowerCase().includes(q)||(e.note||'').toLowerCase().includes(q)||(e.video||'').toLowerCase().includes(q)||(e.category||'').toLowerCase().includes(q));}
  return list.slice().sort((a,b)=>(b.created_at||0)-(a.created_at||0));
}
function renderEntries(){
  const c=document.getElementById('entriesContainer'),h=document.getElementById('entriesHeading'),list=visibleEntries();
  h.textContent=searchQuery.trim()?`Results for "${searchQuery}"`:(selectedVideo==='all'?'All notes':selectedVideo);
  if(list.length===0){c.innerHTML=entries.length===0?`<div class="empty">No notes yet — log your first one above while you watch.</div>`:`<div class="empty">Nothing matches here.</div>`;return;}
  c.innerHTML=`<div class="log-rail">`+list.map(e=>`
    <div class="entry-card"><div class="entry-top"><div class="entry-meta">
      <span class="ts-badge">${escapeHtml(e.timestamp||'—')}</span>
      <span class="cat-chip">${escapeHtml(e.category||'Other')}</span>
      ${selectedVideo==='all'?`<span class="video-tag">${escapeHtml(e.video)}</span>`:''}
    </div><div class="entry-btns"><button class="entry-edit" data-id="${e.id}">Edit</button><button class="entry-del" data-id="${e.id}">Delete</button></div></div>
    <div class="entry-summary">${escapeHtml(e.summary)}</div>
    ${e.note&&e.note!==e.summary?`<div class="entry-note">${escapeHtml(e.note)}</div>`:''}</div>`).join('')+`</div>`;
  c.querySelectorAll('.entry-del').forEach(b=>b.onclick=()=>deleteEntry(b.getAttribute('data-id')));
  c.querySelectorAll('.entry-edit').forEach(b=>b.onclick=()=>openEdit(b.getAttribute('data-id')));
}
function render(){renderVideoList();renderEntries();}
function deleteEntry(id){entries=entries.filter(e=>e.id!==id);saveEntries();render();}

async function organizeWithAI(note,video){
  // Calls the Rust backend, which holds the key and talks to Anthropic. Returns {category, summary, cleaned_note}.
  return await invoke("organize_note",{note,video,apiKey:settings.apiKey,model:settings.model});
}

async function addEntry(){
  const video=document.getElementById('videoInput').value.trim();
  const timestamp=document.getElementById('tsInput').value.trim();
  const note=document.getElementById('noteInput').value.trim();
  const catChoice=document.getElementById('catInput').value;
  const btn=document.getElementById('addBtn');
  if(!video||!note){setStatus("Add at least a video name and a note.",true);return;}

  let category=catChoice, summary=makeSummary(note), cleaned=note;
  if(!catChoice){
    if(settings.apiKey){
      btn.disabled=true;setStatus("Organizing with Claude…");
      try{
        const r=await organizeWithAI(note,video);
        category=r.category||autoCategory(note);
        summary=r.summary||makeSummary(note);
        cleaned=r.cleaned_note||note;
      }catch(e){
        category=autoCategory(note);
        setStatus("AI failed — filed by keywords. Check your key in Settings.",true);
      }
      btn.disabled=false;
    }else{
      category=autoCategory(note);
      setStatus(`No API key — filed by keywords → ${category}`);
    }
  }
  entries.push({id:'e'+Date.now()+Math.random().toString(36).slice(2,7),video,timestamp,category,summary,note:cleaned,created_at:Date.now()});
  document.getElementById('tsInput').value='';document.getElementById('noteInput').value='';document.getElementById('catInput').value='';
  selectedVideo=video;saveEntries();render();
  if(catChoice)setStatus("Added.");
  else if(settings.apiKey)setStatus(`Added → ${category}`);
}

// Edit an existing note
let editingId=null;
function openEdit(id){
  const e=entries.find(x=>x.id===id); if(!e) return;
  editingId=id;
  document.getElementById('editVideo').value=e.video||'';
  document.getElementById('editTs').value=e.timestamp||'';
  document.getElementById('editCat').value=CATEGORIES.includes(e.category)?e.category:'';
  document.getElementById('editNote').value=e.note||'';
  const st=document.getElementById('editStatus'); st.textContent=''; st.className='status';
  document.getElementById('editModal').style.display='flex';
}
function closeEdit(){editingId=null;document.getElementById('editModal').style.display='none';}
function setEditStatus(msg,err){const s=document.getElementById('editStatus');s.textContent=msg||'';s.className='status'+(err?' error':'');}

async function saveEdit(useAi){
  const e=entries.find(x=>x.id===editingId); if(!e) return;
  const video=document.getElementById('editVideo').value.trim();
  const timestamp=document.getElementById('editTs').value.trim();
  const note=document.getElementById('editNote').value.trim();
  const catChoice=document.getElementById('editCat').value;
  if(!video||!note){setEditStatus('Need a video name and note text.',true);return;}

  let category=catChoice||autoCategory(note), summary=makeSummary(note), cleaned=note;
  const aiBtn=document.getElementById('editSaveAiBtn'), plainBtn=document.getElementById('editSaveBtn');
  if(useAi){
    if(settings.apiKey){
      aiBtn.disabled=true;plainBtn.disabled=true;setEditStatus('Reorganizing with Claude…');
      try{
        const r=await organizeWithAI(note,video);
        summary=r.summary||makeSummary(note);
        cleaned=r.cleaned_note||note;
        category=catChoice||r.category||autoCategory(note); // manual category pick wins
      }catch(err){
        category=catChoice||autoCategory(note);
        setEditStatus('AI failed — saved your edits, filed by keywords.',true);
        aiBtn.disabled=false;plainBtn.disabled=false;
      }
    }else{
      setEditStatus('No API key set — saved with keyword category.');
    }
  }
  Object.assign(e,{video,timestamp,category,summary,note:cleaned,updated_at:Date.now()});
  saveEntries();
  if(selectedVideo!=='all' && selectedVideo!==video) selectedVideo=video;
  render();
  closeEdit();
}

// Export / Import
function download(name,text,type){const b=new Blob([text],{type}),u=URL.createObjectURL(b),a=document.createElement('a');a.href=u;a.download=name;a.click();URL.revokeObjectURL(u);}
function exportJson(){download('unity-build-log-backup.json',JSON.stringify(entries,null,2),'application/json');}
function exportMarkdown(){
  const by={};entries.forEach(e=>{(by[e.video]||=[]).push(e);});
  let md='# Unity Build Log\n\n';
  for(const [v,list] of Object.entries(by)){md+=`## ${v}\n\n`;list.sort((a,b)=>(a.timestamp||'').localeCompare(b.timestamp||''));list.forEach(e=>{md+=`- **[${e.timestamp||'—'}] (${e.category})** ${e.summary}\n`;if(e.note&&e.note!==e.summary)md+=`  - ${e.note.replace(/\n/g,' ')}\n`;});md+='\n';}
  download('unity-build-log.md',md,'text/markdown');
}
function importJson(file){const r=new FileReader();r.onload=()=>{try{const inc=JSON.parse(r.result);if(!Array.isArray(inc))throw 0;const ids=new Set(entries.map(e=>e.id));let n=0;inc.forEach(e=>{if(e&&e.id&&!ids.has(e.id)){entries.push(e);n++;}});saveEntries();render();setStatus(`Restored ${n} note${n===1?'':'s'}.`);}catch(e){setStatus("Couldn't read that backup file.",true);}};r.readAsText(file);}

// Settings modal
function openSettings(){
  document.getElementById('apiKeyInput').value=settings.apiKey||'';
  document.getElementById('modelInput').value=settings.model||'claude-haiku-4-5-20251001';
  document.getElementById('settingsStatus').textContent='';
  document.getElementById('settingsModal').style.display='flex';
}
function closeSettings(){document.getElementById('settingsModal').style.display='none';}
async function saveSettings(){
  settings.apiKey=document.getElementById('apiKeyInput').value.trim();
  settings.model=document.getElementById('modelInput').value;
  try{await invoke("save_settings",{settings});document.getElementById('settingsStatus').textContent="Saved.";setTimeout(closeSettings,600);}
  catch(e){const s=document.getElementById('settingsStatus');s.textContent="Could not save settings.";s.className="status error";}
}
async function testKey(){
  const s=document.getElementById('settingsStatus');s.className="status";s.textContent="Testing…";
  const key=document.getElementById('apiKeyInput').value.trim();
  const model=document.getElementById('modelInput').value;
  if(!key){s.textContent="Enter a key first.";s.className="status error";return;}
  try{await invoke("organize_note",{note:"test note: added a rigidbody",video:"test",apiKey:key,model});s.textContent="Key works! ✓";}
  catch(e){s.textContent="Key failed: "+String(e).slice(0,80);s.className="status error";}
}

document.getElementById('addBtn').onclick=addEntry;
document.getElementById('searchInput').oninput=e=>{searchQuery=e.target.value;selectedVideo='all';render();};
document.getElementById('exportJsonBtn').onclick=exportJson;
document.getElementById('exportMdBtn').onclick=exportMarkdown;
document.getElementById('importBtn').onclick=()=>document.getElementById('importFile').click();
document.getElementById('importFile').onchange=e=>{if(e.target.files[0])importJson(e.target.files[0]);e.target.value='';};
document.getElementById('settingsBtn').onclick=openSettings;
document.getElementById('saveSettingsBtn').onclick=saveSettings;
document.getElementById('closeSettingsBtn').onclick=closeSettings;
document.getElementById('testKeyBtn').onclick=testKey;
document.getElementById('editSaveAiBtn').onclick=()=>saveEdit(true);
document.getElementById('editSaveBtn').onclick=()=>saveEdit(false);
document.getElementById('editCancelBtn').onclick=closeEdit;

loadAll();