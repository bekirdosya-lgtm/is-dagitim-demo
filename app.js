"use strict";
const $=s=>document.querySelector(s);
const tr=new Intl.NumberFormat("tr-TR");
const roles=["Mühendis","Tekniker","Kontrol"];
const titles={home:"Genel Bakış",manager:"Yönetici özeti",new:"Yeni Havale",jobs:"Kayıtlar ve Rapor",load:"İş Yükü",staff:"Personel",leave:"İzin ve Görev",settings:"Ayarlar ve Yedek"};

const seed=JSON.parse($("#seed").textContent);
const str=x=>String(x??"").trim();
const norm=x=>str(x).normalize("NFC").replace(/\s+/g," ").toLocaleUpperCase("tr-TR");
const same=(a,b)=>norm(a)===norm(b);
const html=x=>String(x??"").replace(/[&<>"']/g,k=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[k]));
const today=()=>{let d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-")};
function iso(x){let s=str(x);if(/^\d{4}-\d{2}-\d{2}$/.test(s))return s;let m=s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})$/);return m?m[3]+"-"+m[2].padStart(2,"0")+"-"+m[1].padStart(2,"0"):""}
function dateText(x){const d=iso(x);return d?d.split("-").reverse().join("."):str(x)}
let db=seed, startup="";
function completePlaces(data){
 const pairs=[...seed.places,...data.places,...data.jobs.map(j=>[j[1],j[2]])];
 const map=new Map();
 for(const pair of pairs){
  if(!Array.isArray(pair)||!str(pair[0])||!str(pair[1]))continue;
  const k=norm(pair[0])+"|"+norm(pair[1]);
  if(!map.has(k))map.set(k,[str(pair[0]),str(pair[1])]);
 }
 data.places=[...map.values()];
 data.districts=unique([...seed.districts,...data.districts,...data.places.map(p=>p[0])]);
 return data;
}
db=completePlaces(structuredClone(db));
let page="home", jobsPage=0, jobFilter={}, loadOperation="", loadRole="", toastTimer;
// Yıl seçimi yalnızca görünümü değiştirir. Tarih, her havalenin hangi yıla ait olduğunu belirler.
const calendarYear=()=>today().slice(0,4);
const jobYear=row=>iso(row[0]).slice(0,4);
const baseYear=row=>/^\d{4}$/.test(str(row[4]))?str(row[4]):"2026";
// Tercih bu tarayıcı ve program konumu içindir. Veri.json'a veya yedeklere yazılmaz.
const yearPreferenceKey="is-dagitim:yil:"+location.pathname;
function preferredYear(){
 const current=calendarYear();
 try{
  const saved=JSON.parse(localStorage.getItem(yearPreferenceKey)||"null");
  if(saved&&/^[1-9]\d{3}$/.test(saved.year)){
   if(saved.year>saved.chosenIn&&current>=saved.year){localStorage.removeItem(yearPreferenceKey);return current}
   return saved.year
  }
 }catch{}
 return current
}
function saveYearPreference(year){
 try{
  if(year===calendarYear())localStorage.removeItem(yearPreferenceKey);
  else localStorage.setItem(yearPreferenceKey,JSON.stringify({year,chosenIn:calendarYear()}))
 }catch{}
}
let workYear=preferredYear(),formDay="",viewDay="";
const workloadDay=()=>viewDay||formDay||yearDay();
function yearDay(year=workYear){
 const now=today();
 return year===calendarYear()?now:year+"-01-01";
}
function dayInYear(day,year){
 if(!day)return yearDay(year);
 const result=year+day.slice(4);
 return day.slice(4)==="-02-29"&&new Date(result+"T12:00:00").getMonth()!==1?year+"-02-28":result
}
function syncYearBar(){
 const actual=calendarYear(),years=new Set([...numbers().years.keys(),workYear,actual,"2026"]);
 for(const y of [Number(actual),Number(workYear)])for(let offset=-3;offset<=5;offset++)if(y+offset>=1000&&y+offset<=9999)years.add(String(y+offset));
 $("#workYear").innerHTML=option([...years].filter(Boolean).sort(),workYear,"");
 $("#yearPrev").disabled=Number(workYear)<=1000;$("#yearNext").disabled=Number(workYear)>=9999;
  $("#yearNow").hidden=actual===workYear&&preferredYear()===actual;
 $("#workYear").title="Seçtiğiniz yıl bu tarayıcıda hatırlanır. Bu yıl seçeneği takvim yılını izler.";
 $("#yearNow").textContent="Bu yıl · "+actual;
 $("#yearTools").hidden=page==="settings"||page==="leave";
 $("#today").textContent=dateText(today())
}
function yearRange(){
 return {start:workYear+"-01-01",end:workYear+"-12-31"}
}
function setYear(value,fromDate=false){
 const year=String(value);
 if(!/^[1-9]\d{3}$/.test(year)||year===workYear)return;
 if(!fromDate)saveYearPreference(year);
 const old=workYear;viewDay="";
 workYear=year;jobsPage=0;
 Object.assign(jobFilter,yearRange());
 if(page==="new"&&$("#jDate")){
  const input=$("#jDate");
  if(!fromDate){
   input.value=!input.value||input.value===yearDay(old)?yearDay():dayInYear(input.value,year);
   formDay=input.value;
  }
  syncYearBar();
  renderHistory();renderAssignmentStats()
 }else{formDay="";go(page)}
}
$("#workYear").onchange=e=>setYear(e.target.value);
$("#yearPrev").onclick=()=>setYear(Number(workYear)-1);
$("#yearNext").onclick=()=>setYear(Number(workYear)+1);
$("#yearNow").onclick=()=>{saveYearPreference(calendarYear());setYear(calendarYear());syncYearBar()};
function syncDraftDay(){
 const day=$("#jDate").value;
 
 if(day&&iso(day)&&Number(day.slice(0,4))>=1000){
  formDay=day;viewDay="";
  setYear(day.slice(0,4),true)
 }
 renderHistory();renderAssignmentStats()
}
function valid(d){
  return d&&d.version===1&&["jobs","staff","operations","districts","places","leave","loads"].every(k=>Array.isArray(d[k]))&&
    d.jobs.every(r=>Array.isArray(r)&&r.length>=10)&&d.staff.every(s=>typeof s?.name==="string"&&[0,1,2].includes(s.role)&&typeof s.active==="boolean")&&
    d.operations.every(o=>typeof o?.name==="string")&&d.leave.every(l=>Array.isArray(l)&&l.length>=5)&&d.loads.every(l=>Array.isArray(l)&&l.length>=4)
}
async function change(mutator, msg, operation=msg){
  try{
    if(startup)throw Error(startup);
    const next=structuredClone(db);mutator(next);await saveLocal(next,operation);db=next;
    if(msg)toast(msg+(trialOnly?" Yalnızca bu tarayıcıda.":" Ortak liste güncellendi."));return true;
  }catch(e){toast("Değişiklik kaydedilemedi. "+e.message);return false}
}
function toast(msg){$("#toast").textContent=msg;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$("#toast").textContent="",5200)}
function option(values,current="",prompt="Seçin"){
 return (prompt?'<option value="">'+html(prompt)+'</option>':"")+values.map(x=>'<option value="'+html(x)+'"'+(same(x,current)?" selected":"")+'>'+html(x)+'</option>').join("")
}
function field(label,input){return "<label>"+html(label)+input+"</label>"}
function select(id,values,current="",prompt="Seçin",required=false){return '<select id="'+id+'"'+(required?' required':'')+'>'+option(values,current,prompt)+'</select>'}
function input(id,type="text",value="",extra=""){return '<input id="'+id+'" type="'+type+'" value="'+html(value)+'" '+extra+'>'}
function pill(t,cl=""){return '<span class="pill '+cl+'">'+html(t)+'</span>'}
function unique(a){return [...new Map(a.filter(x=>str(x)).map(x=>[norm(x),str(x)])).values()]}
function sorted(a){return a.toSorted((x,y)=>x.localeCompare(y,"tr"))}
function ops(includeArchived=false){
 return sorted(unique(db.operations.filter(o=>includeArchived||!o.archived).map(o=>o.name)));
}
function reportOps(){
 return sorted(unique([...ops(true),...db.jobs.map(j=>j[5])]));
}
function activeOperation(name){
 return db.operations.some(o=>!o.archived&&same(o.name,name));
}
function districtNames(){
 return sorted(unique(db.districts));
}
function neighborhoodNames(district){
 return sorted(unique(db.places.filter(([name])=>same(name,district)).map(([,name])=>name)));
}
async function addNeighborhood(district,value){
 const name=str(value).normalize("NFC").replace(/\s+/g," ");
 if(!districtNames().some(d=>same(d,district))){toast("Önce ilçe seçin.");return null}
 if(!name||name.length>120){toast("1 ile 120 karakter arasında bir mahalle adı girin.");return null}
 if(neighborhoodNames(district).some(n=>same(n,name))){toast("Bu mahalle ilçede zaten kayıtlı.");return null}
 return await change(next=>next.places.push([district,name]),"Mahalle listeye kaydedildi.", "Mahalle eklendi · "+district+" / "+name)?name:null;
}
function staffNames(role){return sorted(unique(db.staff.filter(s=>role==null||s.role===role).map(s=>s.name)))}
function currentLeave(name,day){return db.leave.filter(r=>same(r[0],name)&&iso(r[1])&&iso(r[2])&&iso(r[1])<=day&&day<=iso(r[2]))}
function onDuty(s,day,leave=currentLeave(s.name,day)){
 return s.duty||leave.some(r=>same(r[4],"Geçici görev"));
}
function allowsPriorOverride(status){
 return status==="İzinli"||status==="Pasif";
}
function staffStatus(s,day=today()){
 if(!s.active)return "Pasif";
 const l=currentLeave(s.name,day);
 if(onDuty(s,day,l))return "Görevli";
 if(l.length)return "İzinli";
 return "Dağıtıma uygun";
}
// Daily limits count a person's assignments once per job, across roles. Initial loads never consume a daily slot.
function limitConfig(){
 const saved=db.isTakipAyarlar?.gunluk;
 const valid=x=>Number.isSafeInteger(x)&&x>=0;
 if(!saved)return {general:10,items:[["Cins Değ. (Muhd. Terk. Ve Yıkım Dahil)",3]]};
 return {general:valid(saved.general)?saved.general:10,items:Array.isArray(saved.items)?saved.items.filter(r=>Array.isArray(r)&&str(r[0])&&valid(r[1])):[]}
}
const personKey=(role,name)=>role+"|"+norm(name);
const inc=(map,k,n=1)=>map.set(k,(map.get(k)||0)+n);
const kJob=(key,op)=>JSON.stringify([key,norm(op)]);
// Tekrar anahtarı yıl içermez. Eksik veya 0/0 gibi temsili parseller birbiriyle eşleştirilmez.
function parcelKey(row){
 const p=norm(row[4]);
 if(!str(row[1])||!str(row[2])||!p||!/[^0.\s/–—-]/u.test(p)||["YOK","MUHTELİF","GENEL","TÜMÜ"].includes(p))return "";
 return JSON.stringify([norm(row[1]),norm(row[2]),norm(row[3]),p])
}
function identity(row){
 const parcel=parcelKey(row);
 return parcel&&str(row[5])?kJob(parcel,row[5]):""
}
// Kuralın başlangıcı bilgisayar tarihine veya seçili ekrana değil, havale tarihine bağlıdır.
const excludeRepeats=year=>Number(year)>=2027;
function countRule(year){
 return excludeRepeats(year)?"Aynı parsel ve işlem daha önce aynı kişiye verilmişse yükü artmaz. Önceki yıllar da kontrol edilir.":year+" yılında her ayrı havale, tekrarlar dahil, kişinin iş yüküne eklenir."
}
function emptyYear(){return {rows:[],real:new Map(),base:new Map(),newCount:0,repeatCount:0,reassigned:0}}
let countedDB,workNumbers;
function numbers(){
 if(countedDB!==db){workNumbers=buildNumbers(db);countedDB=db}
 return workNumbers
}
function buildNumbers(db){
 const years=new Map(),days=new Map(),types=new Map(),rules=limitConfig(),caps=new Map(rules.items.map(([op,n])=>[norm(op),n]));
 const meta=new Map(),byJob=new Map(),byParcel=new Map(),firstByPerson=new Map();
 function yearData(y){if(!years.has(y))years.set(y,emptyYear());return years.get(y)}
 function index(map,key,row){if(!key)return;if(!map.has(key))map.set(key,[]);map.get(key).push(row)}
 // Yeni satırlar listenin başına eklenir. Aynı gün için önceden var olan satır önce sayılır.
 const ordered=db.jobs.map((row,i)=>({row,i,day:iso(row[0])})).sort((a,b)=>a.day.localeCompare(b.day)||b.i-a.i);
 for(const {row:j,day} of ordered){
  const op=norm(j[5]),id=identity(j),parcel=parcelKey(j);
  const info={credited:[false,false,false],first:[],again:[],duplicateSlot:[],repeat:false,day,year:day.slice(0,4)};
  meta.set(j,info);
  if(!day)continue;
  const annual=yearData(info.year);
  annual.rows.push(j);
  info.repeat=!!id&&byJob.has(id);
  index(byParcel,parcel,j);index(byJob,id,j);
  if(!days.has(day))days.set(day,{all:new Map(),by:new Map()});
  const daily=days.get(day),seen=new Set();
  for(let i=0;i<3;i++){
   const n=norm(j[6+i]);if(!n)continue;
   const key=personKey(i,n),token=id&&JSON.stringify([id,n]);
   const first=token&&firstByPerson.get(token);
   info.first[i]=first||j;
   if(seen.has(n)){info.duplicateSlot[i]=true;continue}
   seen.add(n);
   // Aynı satırdaki iki unvan tek atamadır. Farklı satırlarda ise önce en eski tarihi koru.
   if(first){
    info.again[i]=true;annual.reassigned++;
    if(excludeRepeats(info.year)){annual.repeatCount++;continue}
   }else if(token)firstByPerson.set(token,j);
   info.credited[i]=true;annual.newCount++;
   if(op)inc(annual.real,kJob(key,op));
   inc(annual.real,kJob(key,""));
   inc(daily.all,n);inc(daily.by,kJob(n,op))
  }
 }
 for(const row of db.loads){
  const [name,role,op,amount]=row,base=yearData(baseYear(row)).base;
  const key=personKey(role,name),kind=kJob(key,op),n=Number(amount);
  if(!str(op)||!Number.isFinite(n)||base.has(kind))continue;
  base.set(kind,n);inc(base,kJob(key,""),n)
 }
 for(const o of db.operations)types.set(norm(o.name),!!o.daily);
 for(const a of years.values())a.rows.reverse();
 for(const map of [byParcel,byJob])for(const list of map.values())list.reverse();
 return {timeline:ordered,years,days,types,meta,byJob,byParcel,general:rules.general,caps};

}
const annualStats=(year=workYear)=>numbers().years.get(String(year))||emptyYear();
const credited=(row,i)=>!!numbers().meta.get(row)?.credited[i];
function jobLoad(s,op="",year=workYear){
 const key=kJob(personKey(s.role,s.name),op),stats=annualStats(year),real=stats.real.get(key)||0,base=stats.base.get(key)||0;
 return {real,base,total:real+base}
}
function matchingRows(row,omit=null){
 const rows=numbers().byJob.get(identity(row))||[];
 return omit?rows.filter(j=>j!==omit):rows
}
function priorRows(row,omit=null){
 const day=iso(row[0]);
 return matchingRows(row,omit).filter(j=>iso(j[0])<=day)
}
function firstFor(rows,name){
 if(!str(name))return null;
 for(let k=rows.length-1;k>=0;k--)if(rows[k].slice(6,9).some(s=>same(s,name)))return rows[k];
 return null
}
function repeatFor(row,name,omit=null){
 return excludeRepeats(jobYear(row))?firstFor(priorRows(row,omit),name):null
}
function capInfo(name,op,day,omit=null){
 const stats=numbers(),counts=stats.days.get(day),n=norm(name);
 const old=omit&&day===iso(omit[0])&&omit.slice(6,9).some((x,i)=>same(x,n)&&credited(omit,i))&&
  (!excludeRepeats(jobYear(omit))||!matchingRows(omit,omit).some(j=>iso(j[0])===day&&j.slice(6,9).some(x=>same(x,n))));
 const all=(counts?.all.get(n)||0)-(old?1:0),kind=(counts?.by.get(kJob(n,op))||0)-(old&&same(omit[5],op)?1:0);
 const general=stats.general,limit=op?stats.caps.get(norm(op))||0:0;
 const reason=general>0&&all>=general?"Günlük toplam "+all+"/"+general:limit>0&&kind>=limit?"İşlem limiti "+kind+"/"+limit:"";
 return {all,kind,general,limit,reason}
}
function draftAvailability(s,d){
 const status=staffStatus(s,d[0]);
 if(status!=="Dağıtıma uygun")return status;
 return capInfo(s.name,d[5],d[0]).reason&&!repeatFor(d,s.name)?"Limit dolu":status
}
function availability(s,op="",day=today()){
 const status=staffStatus(s,day);
 if(status!=="Dağıtıma uygun")return status;
 const cap=capInfo(s.name,op,day);
 return cap.reason?"Limit dolu":status
}
const available=s=>s==="Dağıtıma uygun";
function capText(c,op){
 return (op?"İşlem "+c.kind+(c.limit?"/"+c.limit:"")+" · ":"")+"Genel "+c.all+(c.general?"/"+c.general:"")
}
function canAssign(d,previous=null){
 for(const person of new Set(d.slice(6,9).filter(n=>str(n)))){
  if(previous&&iso(d[0])===iso(previous[0])&&identity(d)===identity(previous)&&same(d[5],previous[5])&&previous.slice(6,9).some(x=>same(x,person)))continue; if(repeatFor(d,person,previous))continue;
  const cap=capInfo(person,d[5],iso(d[0]),previous);
  if(cap.reason){
   toast(person+" için "+dateText(d[0])+" tarihinde limit dolu. "+cap.reason+". Başka personel seçin veya günlük limitleri düzenleyin.");
   return false
  }
 }
 return true
}
// Bu tarih itibarıyla kişinin en son yük aldığı satır. Aynı gün, mevcut kayıt sırası kullanılır.
function rotationFor(day){
 const stats=numbers();
 if(stats.rotation?.day===day)return stats.rotation;
 const last=new Map(),lastSlot=new Map();
 for(let i=0;i<stats.timeline.length;i++){
  const {row,day:date}=stats.timeline[i];
  if(!date)continue;
  if(date>day)break;
  for(let role=0;role<3;role++){
   if(!stats.meta.get(row).credited[role])continue;
   const key=personKey(role,row[6+role]);
   last.set(key,{date,seq:i+1});
   lastSlot.set(role,key)
  }
 }
 return stats.rotation={last,lastSlot,day}
}
function preview(d,role,excluded=new Set()){
 const history=new Map();
 for(const row of priorRows(d)){
  const key=norm(row[6+role]);
  if(key&&!history.has(key))history.set(key,row)
 }
 const members=db.staff.filter(p=>p.role===role),rotation=rotationFor(iso(d[0]));
 const eligible=members.filter(s=>!excluded.has(norm(s.name))&&available(draftAvailability(s,d)));
 const byName=new Map(eligible.map(s=>[norm(s.name),s]));
 let earlier=null;
 for(const key of history.keys())if(byName.has(key)){earlier=byName.get(key);break}
 const slot=members.findIndex(s=>personKey(role,s.name)===rotation.lastSlot.get(role));
 const dayIndex=Math.floor(Date.parse(iso(d[0])+"T00:00:00Z")/86400000);
 const start=slot>=0?slot+1:Math.abs(dayIndex||0)%Math.max(1,members.length);
 function stat(s){
  const {real,base,total}=jobLoad(s,d[5],jobYear(d)),cap=capInfo(s.name,d[5],d[0]);
  const recent=rotation.last.get(personKey(role,s.name));
  return {name:s.name,real,base,total,year:jobYear(d),first:repeatFor(d,s.name),last:history.get(norm(s.name))||null,
   lastDate:recent?.date||"",seq:recent?.seq||0,slot:(members.indexOf(s)-start+members.length)%members.length,
   daily:cap.kind,role,status:draftAvailability(s,d)}
 }
 const ranked=eligible.filter(s=>s!==earlier)
  .map(stat).sort((a,b)=>a.total-b.total||a.seq-b.seq||a.slot-b.slot);
 const next=ranked[0]||null;
 if(next)next.reason=ranked.length===1?"Tek uygun aday":ranked[1].total!==next.total?"Bu işlemde en düşük yük":ranked[1].seq===next.seq?"Eşit yükte dönüşümlü sıra":"Eşit yükte en uzun süredir bekleyen";
 const old=earlier?stat(earlier):null;
 if(old)old.reason="Bu işi daha önce aldı";
 return {old,next,ranked}
}
function impactRows(d,rows){
 const day=iso(d[0]),year=jobYear(d),seen=new Set();
 if(!day)return [];
 return d.slice(6,9).flatMap((name,role)=>{
  if(!str(name))return [];
  const first=firstFor(rows,name),dup=seen.has(norm(name)),s={role,name};
  seen.add(norm(name));
  const current=jobLoad(s,"",year).total;
  // Geri tarihli kayıt aynı yıl içindeki ilk işi öne alabilir. Yıllık toplam iki kez artmaz.
  const replaces=first&&jobYear(first)===year&&iso(first[0])>day&&first.slice(6,9).some((p,i)=>i===role&&same(p,name)&&credited(first,i));
  const effect=dup||(excludeRepeats(year)&&(replaces||first&&iso(first[0])<=day))?0:1;
  return [{s,first:first?dateText(first[0]):dup?"Aynı kişi":"İlk defa",current,next:current+effect,effect,
   changed:first&&iso(first[0])>day&& !dup}]
 })
}
function effectTable(year,entries,saved=false){
 if(!entries.length)return "";
 return '<div class="effectBox"><div class="effectHead">'+html(year)+' · Yıllık dağıtım yükü <small>Başlangıç dahil</small></div>'+
  '<div class="effectScroll"><table><thead><tr><th>Personel</th><th>İlk havale</th><th>'+(saved?'Önceki':'Mevcut')+' yük</th><th>Yeni yük</th><th>Etki</th></tr></thead><tbody>'+
  entries.map(({s,first,current,next,effect,changed})=>'<tr><td>'+html(s.name)+'<small>'+html(roles[s.role])+'</small></td><td>'+html(first)+(changed?'<small>Tarih öne alınıyor</small>':'')+'</td><td>'+tr.format(current)+'</td><td><b>'+tr.format(next)+'</b></td><td><b class="changePill '+(effect?'':'noAdd')+'">'+(effect>=0?'+':'')+effect+'</b></td></tr>').join("")+'</tbody></table></div></div>'
}
function impactHTML(d,rows){
 return effectTable(jobYear(d),impactRows(d,rows))
}
function paintFormState(){
 if(!$("#jobForm"))return;
 const d=draft(),day=d[0],year=jobYear(d),outside=day&&year!==calendarYear(),dirty=d.slice(1).some(Boolean);
 const badge=$("#jobState");
 badge.textContent=dirty?"Henüz kaydedilmedi":"Yeni havale";
 badge.classList.toggle("draft",dirty);
 if($("#jobReceipt")&&(dirty||$("#jobReceipt").dataset.year!==year))$("#jobReceipt").hidden=true;
 $("#yearNotice").innerHTML=outside?'<div><strong>Havale tarihi · '+html(dateText(day))+'</strong><br>Bugün '+dateText(today())+'</div><button type="button" data-today>Bugüne dön</button>':"";
 $("#jobForm [type=submit]").textContent="Havaleyi kaydet";
 $("#suggest").title=(day?dateText(day)+" · ":"")+"Seçtiğiniz personeli korur ve diğer görevler için öneri gösterir. Onay vermeden kayıt yapılmaz.";
 const impact=$("#assignmentEffect");
 const wide=matchMedia("(min-width:1131px)").matches;
 const place=wide?$(".statsCard"):$("#jobForm .formgrid");
 if(place&&impact.parentElement!==place){
  if(wide)place.prepend(impact);else $("#staffDaily").before(impact)
 }
 impact.innerHTML=day&&d[5]?impactHTML(d,matchingRows(d)):"";
 if(impact.innerHTML&&!identity(d))impact.insertAdjacentHTML("beforeend",'<p class="effectHint">Parsel eşleşmesi yapılamıyor. Bu havale yeni iş sayılır.</p>')
}
function assignmentError(message){
 const note=$("#submitNote");
 if(note){
  note.textContent=message;note.className="saveNote problem";
  note.scrollIntoView({block:"nearest"})
 }
}
function refreshReceipt(){
 const title=$("#receiptTitle");
 if(!title)return;
 const pending=trialOnly;
 title.textContent=pending?"✓ Bu tarayıcıya kaydedildi":"✓ Ortak listeye kaydedildi";
 $("#jobReceipt").classList.toggle("temporary",localFile.manual||pending)
}
function savedReceipt(row,impact){
 const year=jobYear(row);
 const entries=impact.map(e=>{
  const next=jobLoad(e.s,"",year).total;
  return {...e,next,effect:next-e.current,first:e.changed||e.first==="İlk defa"?dateText(row[0]):e.first,changed:false}
 });
 const place=row.slice(1,5).filter(x=>str(x)).join(" / ");
 const receipt=$("#jobReceipt");if(!receipt)return;
 receipt.dataset.year=year;receipt.hidden=false;
 receipt.className="jobReceipt";
 const names=entries.map(e=>'<span class="receiptName">'+html(e.s.name)+' <b class="changePill '+(e.effect?'':'noAdd')+'">'+(e.effect>=0?'+':'')+e.effect+'</b></span>').join("");
 receipt.innerHTML='<details><summary><span class="receiptLine"><strong id="receiptTitle"></strong><span>'+html(dateText(row[0]))+'</span>'+
  (names||'<span>Personel seçilmedi</span>')+'<span class="receiptMore">Ayrıntılar</span></span></summary>'+
  '<div class="receiptDetail"><div>'+html([row[5],place,localFile.lastSave].filter(Boolean).join(" · "))+'</div>'+effectTable(year,entries,true)+
  '<div class="actions"><button type="button" id="seeHavale">Kaydı göster</button><button type="button" id="seeLoad">İş yükünü gör</button></div></div></details>';
 refreshReceipt();
 $("#seeHavale").onclick=()=>{
  jobFilter={start:iso(row[0]),end:iso(row[0])};jobsPage=0;reportMode="list";
  go("jobs")
 };
 $("#seeLoad").onclick=()=>{
  loadOperation="";loadRole=str(row[8])?"all":"";viewDay=iso(row[0]);go("load");
  const keys=new Set(entries.map(e=>personKey(e.s.role,e.s.name)));
  for(const tr of document.querySelectorAll("[data-worker]"))if(keys.has(tr.dataset.worker)){
   tr.classList.add("lastAssigned");const parent=tr.closest(".orderScroll");
   if(parent)parent.scrollTop=Math.max(0,tr.offsetTop-80)
  }
 };
 receipt.scrollIntoView({block:"nearest"})
}

let weightLookup;
function operationWeight(op,year=workYear){
 const all=db.isTakipAyarlar?.isKatsayilari?.[year];
 if(weightLookup?.source!==all||!weightLookup){
  const map=new Map();
  if(Array.isArray(all))for(const r of all)if(Array.isArray(r)&&Number.isFinite(r[1])&&r[1]>0)map.set(norm(r[0]),r[1]);
  weightLookup={source:all,map}
 }
 return weightLookup.map.get(norm(op))||1
}
async function editWeights(){
 const year=workYear;
 const choices=reportOps();
 const box='<div id="weightBox"><h2>'+year+' · İşlem katsayıları</h2><p>Bu puanlar sadece yönetici tablosunda kullanılır. Otomatik dağıtım ve gerçek iş adetleri değişmez.</p>'+
 '<p class="hint">İş yüküne dahil edilen her atama, işlem katsayısı kadar puan getirir. Başlangıç yükü puana eklenmez. Varsayılan değer 1’dir.</p>'+
 '<div class="weightList">'+choices.map((op,i)=>'<label><span>'+html(op)+'</span>'+input("weight"+i,"number",operationWeight(op),'required min="0.01" max="10000" step="0.01"')+'</label>').join("")+
 '</div><button type="button" id="resetWeights">Hepsini 1 yap</button></div>';
 const action=modal(box,[cancel,["ok","Katsayıları kaydet",true]]);
 $("#resetWeights").onclick=()=>{for(const field of document.querySelectorAll(".weightList input"))field.value="1"};
 if(await action!=="ok")return;
 const values=choices.map((op,i)=>[op,Number($("#weight"+i).value)]).filter(r=>r[1]!==1);
 if(await change(n=>{const pref=n.isTakipAyarlar??={};pref.isKatsayilari={...pref.isKatsayilari,[year]:values}},"Katsayılar kaydedildi.",year+" · İşlem katsayıları güncellendi")){
  if(page==="manager"&&$("#mgOp"))$("#mgOp").dispatchEvent(new Event("change"))
 }
}
document.addEventListener("click",e=>{if(e.target.closest("[data-weights]"))editWeights()});

matchMedia("(min-width:1131px)").addEventListener("change",()=>{if(page==="new"&&$("#assignmentEffect"))paintFormState()});

function editEffect(d,original){
 const projected=buildNumbers({...db,jobs:db.jobs.map(r=>r===original?d:r)});
 const staff=new Map();
 for(const j of [original,d])j.slice(6,9).forEach((name,role)=>{if(str(name))staff.set(personKey(role,name),{name,role})});
 return [...new Set([jobYear(original),jobYear(d)])].filter(Boolean).map(year=>{
  const yr=projected.years.get(year)||emptyYear();
  const entries=[...staff].map(([key,s])=>{
   const k=kJob(key,""),current=jobLoad(s,"",year).total,next=(yr.base.get(k)||0)+(yr.real.get(k)||0);
   const row=same(d[6+s.role],s.name)?d:original,first=row===d?projected.meta.get(row)?.first[s.role]:numbers().meta.get(row)?.first[s.role];
   return {s,current,next,effect:next-current,first:first?dateText(first[0]):"—"}
  });
  return effectTable(year,entries)
 }).join("")
}

function limitSummary(){
 const cfg=limitConfig(),count=cfg.items.filter(([op,n])=>n>0&&activeOperation(op)).length;
 return 'Kişi başına günlük toplam '+(cfg.general?tr.format(cfg.general)+' iş':'sınırsız')+' · '+tr.format(count)+' işlem türünde ayrıca limit var.'
}
async function openLimits(){
 if($("#dialog").open||localFile.saving||!localFile.active)return;
 const current=limitConfig(),opsNow=ops(),types=numbers().types;
 const numeric='min="0" step="1" placeholder="Sınırsız" inputmode="numeric"';
 const content='<div id="limitEditor"><h2>Günlük iş limitleri</h2><p class="muted">Limitler, havale tarihinde kişi başına uygulanır. İşlem veya genel limitten biri dolunca yeni iş verilemez. 2026’da her ayrı havale günlük limite dahildir. 2027’den itibaren aynı kişiye tekrar verilen iş limiti artırmaz. Boş ya da 0, sınırsız demektir.</p>'+
 '<div class="limitHead">'+field("Genel limit · tüm işler",input("dailyGeneral","number",current.general||"",numeric))+
 '<div class="hint">Örneğin genel limit 10, Cins Değişikliği limiti 3 ise bu 3 iş de toplam 10 işe dahildir.</div></div>'+
 '<h3>İşlem türü başına limit</h3><div class="limitSelect"><button id="limAll" type="button">Tümünü seç</button><button id="limPaid" type="button">Yevmiyeliler</button><button id="limOther" type="button">Yevmiyesizler</button><button id="limNone" type="button">Seçimi kaldır</button></div>'+
 '<div class="limitBulk">'+field("Toplu limit",input("dailyBulk","number","",numeric))+'<button type="button" id="limApply"></button><span id="limNote" class="muted" role="status"></span></div>'+
 '<div class="limitList">'+opsNow.map((op,i)=>'<div><label><input type="checkbox" data-limitcheck="'+i+'"><span>'+html(op)+'</span></label><input type="number" '+numeric+' data-limit-index="'+i+'" aria-label="'+html(op+' günlük limiti')+'" value="'+(numbers().caps.get(norm(op))||"")+'"></div>').join("")+'</div></div>';
 const pending=modal(content,[cancel,["saveCaps","Limitleri kaydet",true]]);
 const all=[...document.querySelectorAll("[data-limitcheck]")],fields=[...document.querySelectorAll("[data-limit-index]")];
 const update=()=>{const count=all.filter(box=>box.checked).length;$("#limApply").disabled=!count;$("#limApply").textContent=count?count+" işleme uygula":"Seçilenlere uygula"};
 const selectWhere=fn=>{all.forEach((box,i)=>{box.checked=fn(!!types.get(norm(opsNow[i])))});update()};
 $("#limAll").onclick=()=>selectWhere(()=>true);$("#limNone").onclick=()=>selectWhere(()=>false);
 $("#limPaid").onclick=()=>selectWhere(p=>p);$("#limOther").onclick=()=>selectWhere(p=>!p);
 all.forEach(b=>b.onchange=update);update();
 let pendingBulk=false;
 $("#dailyBulk").oninput=e=>{pendingBulk=!!e.target.value;$("#limNote").textContent=pendingBulk?"Seçilenlere uygulayın.":""};
 $("#limApply").onclick=()=>{
  const bulk=$("#dailyBulk");if(!bulk.reportValidity())return;
  const n=Number(bulk.value);
  if(!Number.isSafeInteger(n)||n<0){toast("Geçerli bir tam sayı girin.");return}
  all.forEach((b,i)=>{if(b.checked)fields[i].value=n||""});
  pendingBulk=false;
  $("#limNote").textContent="Uygulandı. Kaydetmek için Limitleri kaydet’e basın."
 };
 $("#dialogActions [value=saveCaps]").onclick=e=>{
  if(!pendingBulk)return;
  e.preventDefault();
  $("#limNote").textContent=all.some(b=>b.checked)?"Önce toplu limiti seçili işlemlere uygulayın.":"İşlem seçin veya toplu limiti boş bırakın.";
 };
 if(await pending!=="saveCaps")return;
 const general=Number($("#dailyGeneral").value);
 if(![general,...fields.map(f=>Number(f.value))].every(v=>Number.isSafeInteger(v)&&v>=0)){toast("Limitler sıfır veya pozitif tam sayı olmalı.");return}
 const items=current.items.filter(([name])=>!opsNow.some(op=>same(op,name)));
 fields.forEach((f,i)=>{if(Number(f.value)>0)items.push([opsNow[i],Number(f.value)])});
 if(await change(next=>{next.isTakipAyarlar={...next.isTakipAyarlar,gunluk:{general,items}}},"Günlük limitler kaydedildi.")){
  if(page==="new"){renderAssignmentStats()}
  if(page==="settings"){
   $("#limitSummary").textContent=limitSummary();
   const box=$("#automaticBackups");box.replaceWith(box.cloneNode(false));showAutomaticBackups()
  }
  if(page==="load")loadView();
  if(page==="staff")staffView()
 }
}
document.addEventListener("click",e=>{if(e.target.closest("[data-limits]"))openLimits()});

// Tekrar kontrolünde kimlik ve havale tarihi birlikte değerlendirilir.

function modal(markup,buttons){
 const d=$("#dialog");
 $("#dialogText").innerHTML=markup;
 $("#dialogActions").innerHTML=buttons.map(([value,label,primary])=>'<button value="'+html(value)+'"'+(value==="cancel"?' formnovalidate':'')+(primary?' class="primary"':'')+'>'+html(label)+'</button>').join("");
 return new Promise(resolve=>{
  d.returnValue="cancel";
  function finish(){
   if(d.open)return;
   d.removeEventListener("submit",submit);d.removeEventListener("close",finish);
   resolve(d.returnValue)
  }
  function submit(e){
   if(e.defaultPrevented)return;
   e.preventDefault();d.close(e.submitter?.value||"cancel");finish()
  }
  d.addEventListener("submit",submit);d.addEventListener("close",finish);d.showModal()
 });
}
const cancel=["cancel","İptal",false], confirm=["ok","Tamam",true];
function go(to){
 page=to;syncYearBar();
 document.querySelectorAll("nav button").forEach(b=>b.dataset.go===to?b.setAttribute("aria-current","page"):b.removeAttribute("aria-current"));
 $("#pageTitle").innerHTML="<h1>"+html(titles[to])+"</h1>";
 ({home:home,manager:managerView,new:newForm,jobs:jobs,load:loadView,staff:staffView,leave:leaveView,settings:settings})[to]();
 window.scrollTo(0,0);
}
function table(headers,rows){return '<div class="scroll"><table class="table"><thead><tr>'+headers.map(x=>"<th>"+html(x)+"</th>").join("")+"</tr></thead><tbody>"+rows.join("")+"</tbody></table></div>"}
function td(v,cl=""){return '<td'+(cl?' class="'+cl+'"':'')+'>'+html(v??"")+'</td>'}
function recordFlag(j){
 const info=numbers().meta.get(j);
 if(!info?.day)return "Tarih yok";
 if(!info.repeat)return "";
 const count=j.slice(6,9).filter((x,i)=>str(x)&&!info.duplicateSlot[i]).length,added=info.credited.filter(Boolean).length;
 if(!excludeRepeats(info.year)&&info.again.some(Boolean))return "Tekrar · Yüke dahil +"+added;
 return !count?"Tekrar":!added?"Tekrar · +0":added<count?"Kısmi tekrar · +"+added:"Yeni personel · +"+added
}
// Excel A–J şemasını korumak için evrak numarası açıklamanın ilk satırında saklanır.
function evrakParts(value){
 const raw=String(value??""), match=raw.match(/^Evrak No:[ \t]*([^\n\r]+)(?:\r\n?|\n|$)/i);
 return match?{number:str(match[1]),note:raw.slice(match[0].length)}:{number:"",note:raw}
}
function writeEvrak(number,note){
 const key=str(number);
 return key?"Evrak No: "+key+(note?"\n"+note:""):note
}
function evrakField(id,value=""){
 return field("Evrak no",input(id,"text",value,'autocomplete="off" placeholder="Örn. DENEME-1"'))
}
function evrakDetail(row){
 const {number,note}=evrakParts(row[9]);
 return (number?'<div class="evrakDetail"><strong>Evrak no</strong> '+html(number)+'</div>':"")+
  (note?'<h3>Açıklama</h3><p class="record-note">'+html(note)+'</p>':"")
}
function evrakLabel(j){
 const {number}=evrakParts(j[9]);
 return number?'<small class="evrakLabel">Evrak '+html(number)+'</small>':""
}
// Her havale için çevrimdışı arama dizini. Satır değişince yeni diziye ait giriş kullanılır.
const searchRows=new WeakMap();
function searchFold(v){
 return String(v??"").toLocaleLowerCase("tr-TR").normalize("NFKD").replace(/\p{M}/gu,"").replace(/ı/g,"i").replace(/\s*\/\s*/g,"/").replace(/\s+/g," ").trim()
}
function searchNumber(v){return /^\d+$/.test(v)?v.replace(/^0+(?=\d)/,""):v}
function indexSearchRow(j){
 let item=searchRows.get(j);if(item)return item;
 const parts=j.slice(1,10).map(searchFold),text=parts.join(" "),note=parts[8];
 item={text,ada:searchNumber(parts[2]),parcel:searchNumber(parts[3]),note,
  nums:new Set((text.match(/\d+/g)||[]).map(searchNumber)),
  pairs:new Set((note.match(/\d+\/\d+/g)||[]).map(v=>v.split("/").map(searchNumber).join("/")))}
 searchRows.set(j,item);return item
}
function searchMatchFn(raw){
 let q=searchFold(raw);
 if(!q)return null;
 const checks=[];
 const fieldNo=(name,v)=>{
  const term=searchNumber(v);
  checks.push(name==="ada"?r=>r.ada===term:r=>r.parcel===term)
 };
 // Hem "123 ada 4 parsel" hem "ada 123 parsel 4" biçimlerini tanı.
 q=q.replace(/\b(ada|parsel)\s*[:=]?\s*(\d+)\b\s+(ada|parsel)\s*[:=]?\s*(\d+)\b/g,(_,a,n,b,m)=>{fieldNo(a,n);fieldNo(b,m);return " "});
 q=q.replace(/\b(\d+)\s+(ada|parsel)\b/g,(_,v,k)=>{fieldNo(k,v);return " "});
 q=q.replace(/\b(ada|parsel)\s*[:=]?\s*(\d+)\b/g,(_,k,v)=>{fieldNo(k,v);return " "});
 for(const term of q.split(/[\s,;]+/).filter(Boolean)){
  if(/^\d+\/\d+$/.test(term)){
   const [a,p]=term.split("/").map(searchNumber),pair=a+"/"+p;
   checks.push(r=>(r.ada===a&&r.parcel===p)||r.pairs.has(pair))
  }else if(/^\d+$/.test(term)){
   const v=searchNumber(term);checks.push(r=>r.nums.has(v))
  }else if(/\d/.test(term)){
   checks.push(r=>{
    for(let i=r.text.indexOf(term);i!==-1;i=r.text.indexOf(term,i+1)){
     if(/^\d/.test(term)&&/\d/.test(r.text[i-1]||""))continue;
     if(/\d$/.test(term)&&/\d/.test(r.text[i+term.length]||""))continue;
     return true
    }
    return false
   })
  }else checks.push(r=>r.text.includes(term))
 }
 return j=>{const row=indexSearchRow(j);return checks.every(test=>test(row))}
}
function reportSearchBox(value){
 return '<div class="reportSearch"><label for="fText">Kayıtlarda ara</label><div class="searchLine">'+
  '<span aria-hidden="true" class="searchIcon"></span>'+input("fText","search",value,'placeholder="Personel, ilçe, mahalle, ada/parsel, evrak no, işlem veya açıklama" autocomplete="off" aria-describedby="searchHelp"')+
  '<button type="button" id="clearLookup">Temizle</button></div>'+
  '<small id="searchHelp">Birlikte arayabilirsiniz. Örneğin “Mühendis A Kuzey 12/8”. Arama, seçili tarih ve filtrelerle sınırlıdır.</small></div>'
}

function jobRows(rs){
 return rs.map(j=>{
  const flag=recordFlag(j);
  return "<tr><td>"+html(dateText(j[0]))+evrakLabel(j)+(flag?'<span class="recordFlag">'+html(flag)+'</span>':"")+"</td>"+
   [j[1],j[2],[j[3]??"",j[4]??""].filter(x=>x!=="").join(" / "),j[5],j[6],j[7],j[8]].map(x=>td(x)).join("")+"</tr>"
 })
}
const jobHeaders=["Tarih","İlçe","Mahalle","Ada / Parsel","İşlem","Mühendis","Tekniker","Kontrol"];
function home(){
 const year=annualStats(),month=today().slice(0,7),monthly=year.rows.filter(j=>iso(j[0]).startsWith(month)).length;
 const available=db.staff.filter(s=>s.role<2&&availability(s)==="Dağıtıma uygun").length;
 $("#view").innerHTML=(startup?'<p class="hint warning">'+html(startup)+'</p>':"")+
 '<section class="hero"><div><h2>Havaleler · ' +workYear+'</h2><p>Yıl değiştiğinde eski kayıtlar korunur. '+countRule(workYear)+'</p></div><div class="buttonSet"><button class="primary" data-go="new">Yeni havale</button><button data-go="manager" class="primary">Yönetici özeti</button></div></section>'+
 '<div class="kpis">'+[[year.rows.length,"Havale kaydı"+(workYear===calendarYear()?" · Bu ay "+tr.format(monthly):"")],[year.newCount,"İş yüküne eklenen atama"],[year.reassigned,excludeRepeats(workYear)?"Tekrar atama · Yüke eklenmedi":"Tekrar atama · Yüke dahil"]].map(([n,t])=>'<div class="kpi"><strong>'+tr.format(n)+'</strong><span>'+html(t)+'</span></div>').join("")+'</div>'+
 '<div class="cards"><section class="card"><h2>İş Yükü</h2><p class="muted">Gerçek iş, başlangıç ve dağıtım toplamı</p><button data-go="load">İş yükünü aç</button></section><section class="card"><h2>İzin ve Görev</h2><p class="muted">Bugün dağıtıma uygun kişi sayısı · '+tr.format(available)+'</p><button data-go="leave">Takvimi aç</button></section><section class="card"><h2>Kayıtlar</h2><p class="muted">Parsel ve personel bazında sorgu</p><button data-go="jobs">Kayıtları sorgula</button></section></div>'+
 '<section class="card"><h2>Son havaleler · '+workYear+'</h2>'+(year.rows.length?table(jobHeaders,jobRows(year.rows.slice(0,7))):'<p class="muted">Bu yıl için henüz havale yok. Önceki yıllara üst menüden ulaşabilirsiniz.</p>')+'</section>';
}
function newForm(){
 $("#view").innerHTML='<section id="jobReceipt" hidden role="status"></section><div class="assignLayout"><div><form id="jobForm" class="card"><div class="split formTitle"><h2>Havale bilgileri</h2><span id="jobState"></span><button type="button" data-limits>Günlük limitler</button></div><div class="formgrid"><div class="full" id="yearNotice" role="status"></div>'+
 field("Havale tarihi",input("jDate","date",formDay||yearDay(),'required min="1000-01-01" max="9999-12-31"'))+field("İşlem türü",select("jOp",ops(),"","Seçin",true))+
 field("İlçe",select("jDist",districtNames(),"","Seçin"))+
 '<div>'+field("Mahalle",'<select id="jMah" disabled><option value="">Önce ilçe seçin</option></select>')+
 '<button type="button" id="showMah" class="small-button" disabled>+ Yeni mahalle ekle</button></div>'+
 '<div class="full neighborhood-editor" id="newMahRow" hidden>'+field("Yeni mahalle adı",input("jNewMah","text","","placeholder=Mahalle&#32;1 maxlength=10 autocomplete=off"))+
 '<div class=actions><button type=button id="saveMah" class=primary>Mahalleyi kaydet</button><button type=button id="cancelMah">Vazgeç</button></div></div>'+
 field("Ada",input("jAda","text","","inputmode=numeric maxlength=2 placeholder=1–99"))+field("Parsel",input("jPar","text","","inputmode=numeric maxlength=2 placeholder=1–99"))+'<div class="full" id="jobRepeat" aria-live="polite"></div>'+
 field("Mühendis",select("jEng",staffNames(0)))+field("Tekniker",select("jTech",staffNames(1)))+
 field("Kontrol",select("jControl",staffNames(2),"","İsteğe bağlı"))+evrakField("jEvrak")+
 '<div class="full" id="staffDaily"></div><div class="full" id="assignmentEffect" aria-live="polite"></div><div class="full">'+field("Açıklama",'<textarea id="jNote" readonly placeholder="Denemede açıklama alanı kapalı"></textarea>')+'</div></div>'+
 '<div id="formLimitSummary"></div><div class="saveTools"><div id="submitNote" role="alert"></div><p class="autoHelp">Otomatik Dağıt önce personeli önerir. Onay vermeden kayıt yapılmaz.</p><div class="actions"><button class="primary" type="button" id="suggest">Otomatik Dağıt</button><button type="submit" title="Formdaki personelle havaleyi kaydet">Havaleyi kaydet</button></div></div></form>'+
 '<section class="card"><h2>Parsel geçmişi · Tüm yıllar</h2><div id="history" class="muted">İlçe, mahalle ve parsel girin.</div></section></div>'+statsMarkup()+'</div>';
 const district=$("#jDist"),neighborhood=$("#jMah"),newField=$("#jNewMah");
 const editor=$("#newMahRow"),showButton=$("#showMah");
 function refreshNeighborhoods(selected=""){
  const ilce=district.value;
  neighborhood.disabled=!ilce;
  showButton.disabled=!ilce;
  neighborhood.innerHTML=ilce
   ? option(neighborhoodNames(ilce),selected,"Mahalle seçin")
   : '<option value="">Önce ilçe seçin</option>';
  renderHistory();
 }
 function closeEditor(){
  editor.hidden=true;
  newField.value="";
 }
 async function saveNeighborhood(){
  const name=await addNeighborhood(district.value,newField.value);
  if(!name)return;
  closeEditor();
  refreshNeighborhoods(name);renderAssignmentStats();
  neighborhood.focus();
 }
 district.onchange=()=>{closeEditor();refreshNeighborhoods()};
 showButton.onclick=()=>{editor.hidden=false;newField.focus()};
 $("#cancelMah").onclick=()=>{closeEditor();showButton.focus()};
 $("#saveMah").onclick=saveNeighborhood;
 newField.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();saveNeighborhood()}};
 neighborhood.onchange=renderHistory;
 $("#jDate").onchange=syncDraftDay;
 $("#jobForm").addEventListener("input",()=>{ $("#submitNote").textContent="";paintFormState() });
 $("#jobForm").addEventListener("invalid",e=>assignmentError(e.target.id==="jOp"?"Önce işlem türünü seçin.":"Havale tarihini kontrol edin."),true);
 $("#jobForm").addEventListener("input",e=>{
  if(e.target.id==="jNote"||e.target.id==="jNewMah")return;
  renderHistory();
  if(["jPar","jAda"].includes(e.target.id))renderAssignmentStats()
 });
 $("#jobForm").addEventListener("change",renderHistory);
 $("#jobRepeat").onclick=takeFromHistory;
 $("#yearNotice").onclick=e=>{
  if(e.target.closest("[data-today]")){$("#jDate").value=today();syncDraftDay()}
 };
 $("#suggest").onclick=distribute;$("#jobForm").onsubmit=saveJob;
 updateStatsForm();
}
// Sıralamalar yalnız görünümü değiştirir. Havale sırası ve dağıtım hesabı aynen kalır.
const roleTitles=["Mühendisler","Teknikerler","Kontrol"];
const rankChoices=[["month","İş · Bu ay"],["real","İş · Bu yıl"],["paidMonth","Yevmiye · Bu ay"],["paid","Yevmiye · Bu yıl"],["name","İsim"]];
const workChoices=[["total","Dağıtım toplamı"],["real","Gerçek iş"],["paid","Yevmiye sayısı"],["name","İsim"],["base","Başlangıç yükü"],["count","Günlük iş sayısı"]];
const sortOptions=id=>id==="loadAll"?[...workChoices,["role","Unvan"]]:id.startsWith("load")?workChoices:rankChoices;
const alphaSort=key=>key==="name"||key==="role";
const defaultDirection=key=>alphaSort(key)?"asc":"desc";
function ordering(id){
 const saved=db.isTakipAyarlar?.siralama?.[id],choices=sortOptions(id);
 const key=choices.some(pair=>pair[0]===saved?.key)?saved.key:choices[0][0];
 const dir=["asc","desc"].includes(saved?.dir)?saved.dir:defaultDirection(key);
 return {key,dir}
}
async function saveDisplay(patch){
 if(!localFile.active||localFile.saving||localFile.closed)return false;
 const current=db,next={...current,isTakipAyarlar:{...current.isTakipAyarlar,...patch}};
 try{
  await saveLocal(next,"Görünüm tercihi değişti",false,true);
  db=next;
  if(countedDB===current)countedDB=next;
  if(statsCache?.db===current)statsCache.db=next;
  return true
 }catch(e){toast("Görünüm kaydedilemedi. "+localError(e));return false}
}
function orderList(rows,order,priority=false){
 const {key,dir}=order;
 const name=(a,b)=>a.s.name.localeCompare(b.s.name,"tr-TR")||a.s.role-b.s.role;
 return rows.toSorted((a,b)=>{
  if(priority){const ready=byReady(a.status,b.status);if(ready)return ready}
  const diff=key==="name"?name(a,b):key==="role"?roles[a.s.role].localeCompare(roles[b.s.role],"tr"):a[key]-b[key];
  const secondary=key==="month"?b.real-a.real:key==="paidMonth"?b.paid-a.paid:0;
  return diff*(dir==="asc"?1:-1)||secondary||name(a,b)
 })
}
function orderTools(id,title,order){
 const {key,dir}=order,alpha=alphaSort(key),asc=dir==="asc";
 const label=alpha?(asc?"A → Z":"Z → A"):(asc?"Azdan çoğa":"Çoktan aza");
 const reverse=alpha?(asc?"Z’den A’ya":"A’dan Z’ye"):(asc?"Çoktan aza":"Azdan çoğa");
 const arrow=asc?"↑":"↓";
 return '<div class="orderTools"><select id="'+id+'Sort" data-order-key="'+id+'" aria-label="'+html(title+' sıralama ölçütü')+'" title="Sıralama ölçütü">'+
  sortOptions(id).map(([k,t])=>'<option value="'+k+'"'+(k===key?' selected':'')+'>'+html(t)+'</option>').join("")+'</select>'+
  '<button id="'+id+'Direction" type="button" data-order-dir="'+id+'" data-direction="'+dir+'" aria-label="'+html(title+' · '+label+'. '+reverse+' sırala')+'" title="'+html(label+'. '+reverse+' sırala')+'"><span aria-hidden="true">'+arrow+'</span><span class="dirText">'+label+'</span></button></div>'
}
function orderHeader(id,order,key,caption,full,extra=""){
 const active=order.key===key;
 const symbol=active?(order.dir==="asc"?"↑":"↓"):"";
 const next=active?(order.dir==="asc"?"desc":"asc"):defaultDirection(key);
 const text=full+" · "+(alphaSort(key)?next==="asc"?"A’dan Z’ye":"Z’den A’ya":next==="asc"?"azdan çoğa":"çoktan aza")+" sırala";
 return '<th scope="col" '+extra+' aria-sort="'+(active?order.dir==="asc"?"ascending":"descending":"none")+'"><button type="button" data-col="'+key+'" data-list="'+id+'" title="'+html(text)+'" aria-label="'+html(text)+'">'+html(caption)+(symbol?'<span aria-hidden="true">'+symbol+'</span>':'')+'</button></th>'
}
function wireOrders(root,draw){
 const apply=async(id,key,toggle,focus)=>{
  if(localFile.saving||!id)return;
  const before=ordering(id);
  const dir=toggle&&before.key===key?(before.dir==="asc"?"desc":"asc"):defaultDirection(key);
  const all={...db.isTakipAyarlar?.siralama,[id]:{key,dir}};
  const ok=await saveDisplay({siralama:all});
  if(!root.isConnected)return;
  const others=new Map();
  for(const zone of root.querySelectorAll("[data-position]"))if(zone.dataset.position!==id)others.set(zone.dataset.position,[zone.scrollLeft,zone.scrollTop]);
  draw();
  for(const zone of root.querySelectorAll("[data-position]"))if(others.has(zone.dataset.position))zone.scrollTo(...others.get(zone.dataset.position));
  root.querySelector(focus)?.focus({preventScroll:true});
  const saved=$("#statsSaved");
  if(saved)saved.textContent=ok?localFile.manual?"Paketi indirerek saklayın":"Sıralama kaydedildi":"Önceki seçim korundu"
 };
 root.addEventListener("change",e=>{
  const pick=e.target.closest("[data-order-key]");if(!pick)return;
  apply(pick.dataset.orderKey,pick.value,false,"#"+pick.id)
 });
 root.addEventListener("click",e=>{
  const btn=e.target.closest("[data-order-dir],[data-col]");if(!btn)return;
  const id=btn.dataset.orderDir||btn.dataset.list;
  apply(id,btn.dataset.col||ordering(id).key,true,btn.id?"#"+btn.id:'[data-list="'+id+'"][data-col="'+btn.dataset.col+'"]')
 })
}
function rankCard(id,role,title,rows,chosen,day){
 const order=ordering(id),sorted=orderList(rows,order),label=roleTitles[role];
 const head=(key,short,full,extra)=>orderHeader(id,order,key,short,full,extra);
 const top='<div class="groupTools"><h3>'+label+' <small>'+rows.length+'</small></h3>'+orderTools(id,title+' · '+label,order)+'</div>';
 const header='<tr>'+head("name","Personel","Personel adı",'rowspan="2" class="personCol"')+
  '<th scope="colgroup" colspan="2" class="jobBand">İş</th><th scope="colgroup" colspan="2" class="feeBand">Yevmiye</th></tr>'+
  '<tr>'+head("real","Yıl","İş yükü "+day.slice(0,4))+head("month","Bu ay","Aylık iş")+head("paid","Yıl","Yevmiye "+day.slice(0,4))+head("paidMonth","Bu ay","Aylık yevmiye")+'</tr>';
 const body=sorted.map(({s,status,real,month,paid,paidMonth},ix)=>{
  const isChosen=same(chosen,s.name);
  return '<tr data-stat-person="'+html(personKey(role,s.name))+'" title="'+html(s.name+' · '+status)+'" class="rankEntry'+(isChosen?' picked':'')+'"><td class="rankName"><div><small>'+(ix+1)+'</small><span>'+html(s.name)+'</span></div></td>'+
   [["real",real],["month",month],["paid",paid],["paidMonth",paidMonth]].map(([key,n])=>'<td data-value="'+key+'"'+(order.key===key?' class="activeValue"':'')+'>'+tr.format(n)+'</td>').join("")+'</tr>'
 }).join("");
 return '<section class="personGrid rankCard" data-sort-panel="'+id+'">'+top+'<div class="orderScroll" data-position="'+id+'"><table aria-label="'+html(title+' · '+label)+'"><colgroup><col><col class="rNum rWide"><col class="rNum"><col class="rNum"><col class="rNum"></colgroup><thead>'+header+'</thead><tbody>'+
 (body||'<tr><td colspan="5" class="emptyStat">Uygun personel yok.</td></tr>')+'</tbody></table></div></section>'
}

function statsPrefs(){
 const x=db.isTakipAyarlar?.istatistik??{};
 return {scope:["district","neighborhood","general"].includes(x.scope)?x.scope:"district",byType:!!x.byType,role:["0","1"].includes(x.role)?x.role:"",ready:!!x.ready}
}
function statsMarkup(){
 return '<section class="card statsCard"><div class="split"><h2>Havale istatistikleri</h2><span id="statsPeriod" class="chip"></span></div>'+
 '<div class="statControls">'+field("Bölge",'<select id="statsScope"><option value="district">İlçe</option><option value="neighborhood">Mahalle</option><option value="general">Genel</option></select>')+
 field("Bölgedeki işler",'<select id="statsByType"><option value="all">Tüm işlemler</option><option value="one">Seçili işlem</option></select>')+
 field("Unvan",'<select id="statsRole"><option value="">İki unvan</option><option value="0">Mühendis</option><option value="1">Tekniker</option></select>')+'</div>'+
 '<div class="split statCheck"><label class="rowCheck"><input id="statsReady" type="checkbox">Yalnızca uygunlar</label><small id="statsSaved">Seçimler hatırlanır</small></div>'+
 '<div class="statsStack"><div id="opStats"></div><div id="placeStats"></div></div>'+
 '<p class="muted statCaption" id="statsNote"></p></section>'
}
function syncStatControls(){
 const prefs=statsPrefs();
 $("#statsScope").value=prefs.scope;$("#statsRole").value=prefs.role;$("#statsReady").checked=prefs.ready;$("#statsByType").value=prefs.byType?"one":"all"
}
function initStats(){
 wireOrders($(".statsStack"),renderAssignmentStats);
 syncStatControls();
 for(const key of ["statsScope","statsByType","statsRole","statsReady"])$("#"+key).onchange=async()=>{
  const settings={scope:$("#statsScope").value,role:$("#statsRole").value,byType:$("#statsByType").value==="one",ready:$("#statsReady").checked};
  const ok=await saveDisplay({istatistik:settings});
  if(!$("#statsScope"))return;
  if(!ok)syncStatControls();
  $("#statsSaved").textContent=ok?localFile.manual?"Paketi indirerek saklayın":"Görünüm kaydedildi":"Önceki seçim korundu";
  renderAssignmentStats()
 };
 renderAssignmentStats()
}
let statsCache;
function rankData(d,p){
 const [day,dist,neighborhood,,,op]=d;
 const key=JSON.stringify([day?.slice(0,7),dist,neighborhood,op,p.scope,p.byType]);
 if(statsCache?.db===db&&statsCache.key===key)return statsCache.data;
 const map=new Map(),month=day.slice(0,7),year=day.slice(0,4),paid=numbers().types;
 for(const j of annualStats(year).rows){
  const date=iso(j[0]),thisMonth=!!month&&date.startsWith(month),inType=!!op&&same(j[5],op);
  const inArea=(p.scope==="general"||dist&&same(j[1],dist)&&(p.scope==="district"||neighborhood&&same(j[2],neighborhood)))&&(!p.byType||inType);
  const yearly=!!year&&date.startsWith(year+"-")&&paid.get(norm(j[5]));
  if(!inArea&&!inType&&!yearly)continue;
  for(let i=0;i<2;i++){
   if(!credited(j,i))continue;
   const person=personKey(i,j[6+i]);
   if(!map.has(person))map.set(person,[0,0,0,0,0,0,0,0]);
   const v=map.get(person);
   if(inType){v[0]++;if(thisMonth)v[1]++}
   if(inArea){v[2]++;if(thisMonth)v[3]++}
   if(yearly){v[4]++;if(thisMonth)v[5]++;if(inArea){v[6]++;if(thisMonth)v[7]++}}
  }
 }
 statsCache={db,key,data:map};return map
}
function renderAssignmentStats(){
 if(!$("#opStats"))return;
 const d=draft(),[day,dist,neighborhood,,,op]=d,p=statsPrefs();
 const data=rankData(d,p),date=day?new Date(day+"T12:00:00"):null;
 $("#statsPeriod").textContent=date?date.toLocaleDateString("tr-TR",{month:"long",year:"numeric"}):"Tarih seçin";
 const group=db.staff.filter(s=>s.role<2&&(!p.role||s.role===Number(p.role))).map(s=>({
  s,status:day?draftAvailability(s,d):availability(s,op),v:data.get(personKey(s.role,s.name))||[0,0,0,0,0,0,0,0]
 })).filter(r=>!p.ready||available(r.status));
 function panel(prefix,title,label,idx,empty){
  const heading='<div class="rankTitle"><strong>'+html(title)+'</strong><span>'+html(label)+'</span></div>';
  if(empty||!day)return heading+'<div class="emptyStat">'+html(!day?"Önce tarihi seçin.":empty)+'</div>';
  return heading+'<div class="rankColumns">'+[0,1].filter(i=>!p.role||i===Number(p.role)).map(i=>{
   const rows=group.filter(r=>r.s.role===i).map(({s,status,v})=>({s,status,real:v[idx],month:v[idx+1],paid:v[idx+4],paidMonth:v[idx+5]}));
   return rankCard(prefix+i,i,title,rows,d[i+6],day)
  }).join("")+'</div>'
 }
 const region=p.scope==="general"?"Genel":p.scope==="district"?"İlçe":"Mahalle";
 const label=p.scope==="general"?"Tüm bölgeler":p.scope==="district"?dist:[dist,neighborhood].filter(Boolean).join(" / ");
 const need=p.scope!=="general"&&!dist?"İlçe seçin.":p.scope==="neighborhood"&&!neighborhood?"Mahalle seçin.":p.byType&&!op?"İşlem türü seçin.":"";
 $("#opStats").innerHTML=panel("op","İşlem istatistiği",op||"Seçilen işlem",0,op?"":"Personel sayılarını görmek için işlem türü seçin.");
 $("#placeStats").innerHTML=panel("area",region+" istatistiği",label||"",2,need);
 $("#statsNote").textContent=countRule(day?day.slice(0,4):workYear)+" Üstte tüm yevmiyeli işler, altta bölge seçimine uyanlar gösterilir.";
 paintFormState();

 const total=numbers().general,kind=numbers().caps.get(norm(op))||0;
 $("#formLimitSummary").textContent="Günlük limit · Genel "+(total||"sınırsız")+(op?" · Bu işlem "+(kind||"sınırsız"):"");
 $("#staffDaily").innerHTML=d.slice(6,9).flatMap((person,i)=>{
  if(!person||!day)return [];
   const c=capInfo(person,op,day),repeat=repeatFor(d,person);
   return ['<div class="'+(c.reason&&!repeat?"warning":"")+'"><b>'+html(roles[i])+'</b> · '+html(capText(c,op))+(repeat?' · Tekrar +0':c.reason?' · <strong>Limit dolu</strong>':'')+'</div>']
 }).join("")
}
function updateStatsForm(){
 const allowed=["jDate","jOp","jDist","jMah","jEng","jTech","jControl"];
 $("#jobForm").addEventListener("change",e=>{if(allowed.includes(e.target.id))renderAssignmentStats()});
 initStats()
}

function draft(){const row=["jDate","jDist","jMah","jAda","jPar","jOp","jEng","jTech","jControl","jNote"].map(x=>str($("#"+x).value));row[9]=writeEvrak($("#jEvrak").value,row[9]);return row}
function pendingNeighborhood(){
 if(!$("#newMahRow").hidden&&str($("#jNewMah").value)){
  toast("Önce Mahalleyi kaydet düğmesine basın veya Vazgeç’i seçin.");
  $("#jNewMah").focus();
  return true;
 }
 return false;
}

// Aynı işlemin geçmişi kişiye göre birleştirilir. Sonraki tarihler öneriye girmez.
function previousPeople(d,rows){
 const index=new Map(),day=iso(d[0]);
 if(!day)return [];
 for(const row of rows){
  const date=iso(row[0]);
  if(!date||date>day)continue;
  const seen=new Set();
  for(let role=0;role<3;role++){
   const name=str(row[6+role]),key=norm(name);
   if(!key)continue;
   if(!index.has(key))index.set(key,{name,key,first:date,last:date,count:0,roles:new Set()});
   const p=index.get(key);
   if(!seen.has(key)){p.count++;seen.add(key)}
   p.roles.add(role);
   if(date<p.first)p.first=date;
   if(date>p.last)p.last=date
  }
 }
 return [...index.values()].sort((a,b)=>Math.min(...a.roles)-Math.min(...b.roles)||a.first.localeCompare(b.first)||a.name.localeCompare(b.name,"tr"))
}
function previousPeopleHTML(d,rows,mode="read"){
 const people=previousPeople(d,rows);
 if(!people.length)return "";
 const choices=mode!=="read",inside=mode==="proposal";
 const cards=people.map(p=>{
  const last=p.first===p.last?"":" · Son "+dateText(p.last);
  const buttons=[...p.roles].sort().map(role=>{
   const s=db.staff.find(t=>t.role===role&&norm(t.name)===p.key);
   const status=s?draftAvailability(s,d):"Eski personel";
   const selected=same(d[6+role],p.name);
   const used=d.slice(6,9).some((n,i)=>i!==role&&same(n,p.name));
   const ready=available(status)&&!used;
   const desc=used?"Başka görevde seçili":ready?"Uygun":status;
   const action=choices&&ready&&!selected?'<button type="button" class="takePrevious" data-take-role="'+role+'" data-take-name="'+html(s.name)+'" aria-label="'+html(p.name+" · "+roles[role]+" olarak seç")+'">Seç</button>':"";
   const text=selected&&ready?(inside?"Öneride":"Seçili"):desc;
   return '<span class="teamRole"><span>'+html(roles[role])+'</span><b class="teamState '+(ready?(selected?"picked":"ready"):"away")+'">'+html(text)+'</b>'+action+'</span>'
  }).join("");
  return '<div class="previousRow"><div class="previousName"><strong>'+html(p.name)+'</strong><small>İlk '+dateText(p.first)+last+' · '+tr.format(p.count)+' havale</small></div><div class="previousRoles">'+buttons+'</div></div>'
 }).join("");
 return '<div class="previousPeople"><div class="previousHead"><strong>Önceki personel · '+tr.format(people.length)+' kişi</strong><span>'+dateText(d[0])+' itibarıyla</span></div>'+cards+'</div>'
}
function repeatPanel(d,matches,showButton=false,correctedRow=null){
 if(!matches.length)return "";
 const day=iso(d[0]),prior=matches.filter(j=>day&&iso(j[0])<=day),latest=prior[0];
 const lead=latest?"Tekrar gelen iş · Son havale "+dateText(latest[0]):day?"Daha ileri tarihli havale · "+dateText(matches.at(-1)[0]):"Aynı parsel ve işlem bulundu";
 const history=previousPeopleHTML(d,prior,showButton?"form":"read");
 const future=matches.length-prior.length;
 const note=day?(future&&prior.length?future+" ileri tarihli havale öneriye katılmadı. ":"")+countRule(jobYear(d)):"Önce havale tarihini seçin.";
 return '<div class="repeatPanel"><div class="repeatHeading"><strong class="repeatLead">'+html(lead)+'</strong>'+
  (showButton&&latest&&latest.slice(6,9).some(str)?'<button type="button" data-copy-team>Son ekibi seç</button>':"")+'</div>'+
  history+'<div>'+html(note)+'</div>'+(showButton?"":correctedRow?editEffect(d,correctedRow):impactHTML(d,matches))+'</div>'
}
function choosePrevious(d,role,name){
 if(!Number.isInteger(role)||role<0||role>2||!str(name))return false;
 const s=db.staff.find(t=>t.role===role&&same(t.name,name));
 if(!s||!available(draftAvailability(s,d)))return false;
 if(!priorRows(d).some(row=>same(row[6+role],s.name)))return false;
 if(d.slice(6,9).some((n,i)=>i!==role&&same(n,s.name)))return false;
 d[6+role]=s.name;return true
}
function fillDraftPeople(d){
 ["jEng","jTech","jControl"].forEach((id,i)=>{$("#"+id).value=d[i+6]||""});
 renderHistory();renderAssignmentStats();
 const msg=$("#submitNote");msg.className="saveNote";
 msg.textContent="Personel forma aktarıldı. Havale henüz kaydedilmedi."
}
function takeFromHistory(e){
 const single=e.target.closest("[data-take-role]"),d=draft();
 if(single){
  if(choosePrevious(d,Number(single.dataset.takeRole),single.dataset.takeName))fillDraftPeople(d);
  else assignmentError("Bu kişi seçilen tarihte uygun değil.");
  return
 }
 if(!e.target.closest("[data-copy-team]"))return;
 const last=priorRows(d)[0];if(!last)return;
 const skipped=[];
 for(let role=0;role<3;role++){
  const name=str(last[role+6]);if(!name)continue;
  if(!choosePrevious(d,role,name))skipped.push(name)
 }
 fillDraftPeople(d);
 if(skipped.length)assignmentError("Uygun olmadığı için aktarılmayan personel · "+skipped.join(", ")+". Seçimleri kontrol edin.")
}
function renderHistory(){
 const d=draft(),key=parcelKey(d),target=$("#history");
 $("#jobRepeat").innerHTML="";
 if(!key){target.textContent="Tekrar kontrolü için ilçe, mahalle ve parsel girin.";return}
 const hs=numbers().byParcel.get(key)||[],matches=matchingRows(d);
 const duplicate=duplicateToday(matches,d);
 const shown=matches.length?[...matches,...hs.filter(j=>!same(j[5],d[5]))]:hs;
 $("#jobRepeat").innerHTML=repeatPanel(d,matches,true);
 target.innerHTML=hs.length
  ?'<p>'+hs.length+' parsel kaydı'+(d[5]?' · '+matches.length+' aynı işlem':'')+'</p>'+
   (duplicate?'<p class="hint warning"><strong>Aynı gün bu işlem için havale var.</strong></p>':"")+
   '<div>'+shown.slice(0,8).map(historyRecord).join("")+'</div>'+
   (shown.length>8?'<details><summary>Kalan '+(shown.length-8)+' havaleyi göster</summary>'+shown.slice(8).map(historyRecord).join("")+'</details>':"")
  :"Bu parsel için kayıt bulunamadı."
}

// Seçilen personeli koru. Her boş görevde önce o tarihte çalışabilen son ekibi değerlendir.
function autoTeam(d){
 const used=new Set(d.slice(6,9).filter(Boolean).map(norm));
 for(let role=0;role<2;role++){
  if(d[6+role])continue;
  const {old,next}=preview(d,role,used);
  const candidate=old&&available(old.status)?old:next;
  if(candidate){d[6+role]=candidate.name;used.add(norm(candidate.name))}
 }
}
// Öneri kendi taslağında çalışır. İptal formu, kayıtları ve dosyayı olduğu gibi bırakır.
async function reviewDistribution(d,matches,original){
 const initial=d.slice(),past=priorRows(d);
 const sameDay=duplicateToday(matches,d);
 const sameDayNote=sameDay?'<p class="reviewAlert">Aynı gün aynı işlem için havale var. Onaylarsanız ayrı bir kayıt oluşacak.</p>':"";
 const future=matches.length>past.length?'<p class="reviewAlert">İleri tarihli havale var. Öneri yalnızca seçilen güne kadar verilen işleri kullanır.</p>':"";
 const place=d.slice(1,5).filter(str).join(" / ");
 function fields(){
  return [0,1].map(role=>{
   const selected=d[6+role];
   if(!selected)return "";
   const used=new Set(d.slice(6,9).filter((x,i)=>i!==role&&str(x)).map(norm));
   const {old,ranked}=preview(d,role,used);
   const candidates=old?[old,...ranked]:ranked;
   const chosen=candidates.find(t=>same(t.name,selected));
   const reason=!same(initial[role+6],selected)?"Öneride değiştirdiniz":original[role+6]?"Formdaki seçiminiz":chosen?.reason||"Uygun personel";
   const options=candidates.map(t=>'<option value="'+html(t.name)+'"'+(same(t.name,selected)?" selected":"")+'>'+html(t.name)+(t.last?" · Önceki":"")+'</option>').join("");
   return '<label class="reviewChoice">'+html(roles[role])+'<select data-proposed-role="'+role+'" aria-label="'+html(roles[role])+' seçimi">'+options+'</select>'+
    '<small>'+html(reason)+'</small><span>Bu işlemdeki yük · '+tr.format(chosen?.total||0)+'</span></label>'
  }).join("")
 }
 function content(){
  return '<div class="reviewFields">'+fields()+'</div>'+previousPeopleHTML(d,past,"proposal")+
   impactHTML(d,matches)+'<p class="reviewHint">Forma aktar yalnızca isimleri doldurur. Dağıt ve kaydet seçilen ekibe havale yapar.</p>'
 }
 const markup='<div class="reviewTitle"><h2>Dağıtım önerisi</h2><span>Henüz kaydedilmedi</span></div>'+
  '<p class="reviewJob"><strong>'+html(dateText(d[0])+' · '+d[5])+'</strong>'+(place?'<br>'+html(place):"")+'</p>'+
  sameDayNote+future+'<div id="distributionReview">'+content()+'</div>';
 const pending=modal(markup,[cancel,["ok","Forma aktar"],["commit","Dağıt ve kaydet",true]]);
 const box=$("#distributionReview");
 function paint(role){
  box.innerHTML=content();
  box.querySelector('[data-proposed-role="'+role+'"]')?.focus({preventScroll:true})
 }
 box.onchange=e=>{
  const select=e.target.closest("[data-proposed-role]");if(!select)return;
  const role=Number(select.dataset.proposedRole);
  if(role!==0&&role!==1)return;
  const s=db.staff.find(t=>t.role===role&&same(t.name,select.value));
  if(s&&available(draftAvailability(s,d))&&!d.slice(6,9).some((n,i)=>i!==role&&same(n,s.name)))d[role+6]=s.name;
  paint(role)
 };
 box.onclick=e=>{
  const button=e.target.closest("[data-take-role]");if(!button)return;
  const role=Number(button.dataset.takeRole);
  if(choosePrevious(d,role,button.dataset.takeName))paint(role)
 };
 $("#dialog").scrollTop=0;
 try{return await pending}
 finally{box.onclick=box.onchange=null}
}

let submittingJob=false;
function distribute(){return saveJob(null,true)}
async function saveJob(e,automatic=false){
 e?.preventDefault();
 if(submittingJob||localFile.saving||$("#dialog").open||!$("#jobForm"))return;
 if(pendingNeighborhood()){assignmentError($("#toast").textContent);return}
 if(!$("#jobForm").reportValidity())return;
 const d=draft();
 if(!iso(d[0])||!activeOperation(d[5])){assignmentError("Tarih ve aktif işlem türü gerekli.");return}
 const original=d.slice(),source=db,form=$("#jobForm");
 submittingJob=true;
 try{
  if(automatic){
   autoTeam(d);
   if(!d[6]&&!d[7]){
    assignmentError("Uygun personel bulunamadı. İzinleri, görevleri ve günlük limitleri kontrol edin.");return
   }
   const missing=[0,1].find(i=>!d[6+i]&&db.staff.some(s=>s.role===i));
   if(missing!==undefined){
    assignmentError("Uygun "+roles[missing].toLocaleLowerCase("tr-TR")+" bulunamadı. Tek kişiyle devam etmek için personeli seçip Havaleyi kaydet’e basın.");return
   }
  }
  for(let i=0;i<3;i++)if(d[i+6]){
   const s=db.staff.find(s=>s.role===i&&same(s.name,d[6+i]));
   if(!s){assignmentError("Seçilen "+roles[i].toLocaleLowerCase("tr-TR")+" listede bulunamadı.");return}
   const durum=staffStatus(s,d[0]);
   if(onDuty(s,d[0])){assignmentError(s.name+" görevli ve dağıtıma uygun değil.");return}
   if(allowsPriorOverride(durum)){
    const before=priorRows(d).find(j=>str(j[6+i]));
    const previous=before&&i<2&&same(before[6+i],s.name);
    const note=s.name+" "+durum.toLocaleLowerCase("tr-TR")+". ";
    if(!previous||automatic){
     assignmentError(note+(previous?"Otomatik dağıtım için seçimi temizleyin. Önceki personele vermek için Havaleyi kaydet’i kullanın.":"Uygun bir personel seçin."));return
    }
    const yes=await modal("<h2>Önceki personele verilsin mi?</h2><p>"+html(note)+"Bu işlemi daha önce aldı. "+html(countRule(jobYear(d)))+"</p>",[cancel,["yes","Önceki personele ver",true]]);
    if(yes!=="yes")return
   }
  }
  if(!canAssign(d)){assignmentError($("#toast").textContent);return}
  const matches=matchingRows(d);
  if(automatic){
   const choice=await reviewDistribution(d,matches,original);
   if(choice!=="commit"&&choice!=="ok")return;
   if(form!==$("#jobForm")||source!==db||JSON.stringify(original)!==JSON.stringify(draft())){
    assignmentError("Form veya kayıtlar değişti. Dağıtım önerisini yeniden açın.");return
   }
   // Sadece onay ekranında görünen son seçimleri doğrula. Ekibi tekrar hesaplama.
   for(let role=0;role<3;role++)if(d[6+role]){
    const s=db.staff.find(p=>p.role===role&&same(p.name,d[6+role]));
    if(!s||!available(draftAvailability(s,d))){
     assignmentError(d[6+role]+" bu tarihte uygun değil. Seçimi kontrol edin.");return
    }
   }
   if(choice==="ok"){fillDraftPeople(d);return}
  }else if(!await confirmHavaleRepeat(d,matches)){
   assignmentError("Havale kaydedilmedi. Formu düzenleyip yeniden kaydedebilirsiniz.");return
  }
  const impact=impactRows(d,matches);
  $("#submitNote").textContent="Havale kaydediliyor…";$("#submitNote").className="saveNote";
  if(await change(next=>{
    next.jobs.unshift(d);
    if(d[1]&&d[2]&&!next.places.some(p=>same(p[0],d[1])&&same(p[1],d[2])))next.places.push([d[1],d[2]]);
   },"","Havale · "+d[5]+(d[1]?" · "+[d[1],d[2],d[3],d[4]].filter(Boolean).join(" / "):""))){
    const saved=db.jobs[0];
    formDay=jobYear(d)===calendarYear()?"":d[0];viewDay=iso(d[0]);
    if(jobYear(d)!==workYear)setYear(jobYear(d),true);
    syncYearBar();newForm();savedReceipt(saved,impact)
  }else assignmentError($("#toast").textContent||"Havale kaydedilemedi.")
 }finally{submittingJob=false}
}
function download(name,data,type){const url=URL.createObjectURL(new Blob([data],{type}));const a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000)}
function csv(rows){
 return "\ufeff"+rows.map(r=>r.map(v=>{let s=String(v??"");if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}).join(";")).join("\r\n")
}
let reportSize=50, reportMode="list", reportPeriod="month", chartRole="6", redrawReport=null;

function reportCharts(result, yev){
 if(!result.length)return '<p class="hint">Seçilen filtrelerle eşleşen kayıt bulunamadı.</p>';
 const countBy = (getter,missing="")=>{
  const totals=new Map();
  for(const row of result){
   const label=str(getter(row))||missing;
   if(!label)continue;
   const key=norm(label);
   const item=totals.get(key)??{label,n:0};
   item.n++;
   totals.set(key,item);
  }
  return [...totals.values()];
 };
 function categoryCard(title, rows, empty){
  const top=rows.sort((a,b)=>b.n-a.n||a.label.localeCompare(b.label,"tr")).slice(0,8);
  const max=top[0]?.n||1;
  return '<section class="card chart-card"><h2>'+html(title)+'</h2>'+
   (top.length?'<div class="chart-ranks">'+top.map(({label,n})=>
    '<div class="chart-rank"><div class="split"><span>'+html(label)+'</span><strong>'+tr.format(n)+'</strong></div>'+
    '<div class="chart-track" aria-hidden="true"><div style="width:'+100*n/max+'%"></div></div></div>').join("")+'</div>':'<p class="muted">'+html(empty)+'</p>')+'</section>';
 }
 const periods=countBy(j=>{
  const d=iso(j[0]);
  if(!d)return "";
  return reportPeriod==="year"?d.slice(0,4):reportPeriod==="day"?d:d.slice(0,7);
 }).sort((a,b)=>a.label.localeCompare(b.label));
 const shown=periods.slice(-12);
 const max=Math.max(1,...shown.map(x=>x.n));
 const formatPeriod=label=>reportPeriod==="year"?label:reportPeriod==="day"?dateText(label).slice(0,5):label.slice(5)+"."+label.slice(0,4);
 const validCount=periods.reduce((n,x)=>n+x.n,0);
 const trend='<section class="card chart-card trend-card"><div class="split"><h2>Havale zaman grafiği</h2>'+
  field("Dönem",'<select id="chartPeriod"><option value="day">Güne göre</option><option value="month">Aya göre</option><option value="year">Yıla göre</option></select>')+'</div>'+
  '<p class="muted">'+(periods.length>12?'Kayıt bulunan son 12 dönem. ':'Kayıt bulunan dönemler. ')+
  tr.format(validCount)+' tarihli kayıt'+(result.length>validCount?' · '+tr.format(result.length-validCount)+' tarihi okunamayan kayıt':'')+'</p>'+
  (shown.length?'<div class="chart-scroll"><div class="chart-timeline" style="--points:'+shown.length+'">'+shown.map(({label,n})=>
    '<div class="chart-tick" title="'+html(label+' · '+tr.format(n)+' kayıt')+'"><strong>'+tr.format(n)+'</strong>'+
    '<div class="chart-column" style="height:'+Math.max(3,126*n/max)+'px" aria-hidden="true"></div><span>'+html(formatPeriod(label))+'</span></div>').join("")+'</div></div>':'<p>Grafik için geçerli tarih bulunamadı.</p>')+'</section>';
 const opIndex=new Map(db.operations.map(o=>[norm(o.name),Boolean(o.daily)]));
 const noType=result.filter(j=>!opIndex.has(norm(j[5]))).length;
 const classes=[
  ["Yevmiyeli",yev,"#097f73"],
  ["Yevmiyesiz",result.length-yev-noType,"#30789e"],
  ["Tür bilgisi yok",noType,"#adc6cc"]
 ];
 let at=0;
 const gradient=classes.filter(([,n])=>n>0).map(([,n,color])=>{
  const from=at;at+=100*n/result.length;return color+" "+from+"% "+at+"%";
 }).join(",");
 const donuts='<section class="card chart-card"><h2>Yevmiye dağılımı</h2><div class="chart-donut-layout">'+
  '<div class="chart-donut" aria-hidden="true" style="background:conic-gradient('+gradient+')"><b>'+tr.format(result.length)+'</b></div>'+
  '<div>'+classes.map(([label,n,color])=>'<div class="chart-legend"><i aria-hidden="true" style="background:'+color+'"></i>'+html(label)+' <strong>'+tr.format(n)+'</strong></div>').join("")+'</div></div></section>';
 const roleLabel={"6":"Mühendis","7":"Tekniker","8":"Kontrol"}[chartRole];
 return '<div class="reports-charts">'+trend+donuts+
  categoryCard("İşlem türüne göre",countBy(j=>j[5],"İşlem belirtilmemiş"),"İşlem bulunamadı.")+
  categoryCard("İlçeye göre",countBy(j=>j[1],"İlçe belirtilmemiş"),"İlçe bulunamadı.")+
  '<div class="report-person-chart">'+field("Personel grafiği",'<select id="chartRole"><option value="6">Mühendis</option><option value="7">Tekniker</option><option value="8">Kontrol</option></select>')+
  categoryCard(roleLabel+" · iş yükü",countBy(j=>credited(j,Number(chartRole)-6)?j[Number(chartRole)]:""),"Bu filtrelerle personel ataması bulunamadı.")+'</div></div>';
}

function jobs(){
 const f=jobFilter;if(f.start===undefined&&f.end===undefined)Object.assign(f,yearRange());
 $("#view").innerHTML='<section class=card><div class="split scopeActions"><h2>Havale sorgusu</h2><div class="buttonSet"><button type="button" id="scopeYear">'+workYear+' yılı</button><button type="button" id="scopeAll">Tüm yıllar</button></div></div>'+reportSearchBox(f.text)+'<div class=filters>'+
 field("Başlangıç",input("fStart","date",f.start))+field("Bitiş",input("fEnd","date",f.end))+
 field("İşlem",select("fOp",reportOps(),f.op,"Tümü"))+field("İlçe",select("fDist",sorted(unique(db.districts)),f.dist,"Tümü"))+
 field("Personel",select("fName",staffNames(),f.name,"Tümü"))+
 '</div><div class="split report-toolbar"><p id="jobStats" class="muted" aria-live="polite"></p><div class="xTools"><button id="xRead" type="button" title="Dosya aktarımı denemede kapalı">Excel’den al</button><button id="xWrite" type="button">Excel’e yaz</button><button id="csv">CSV indir</button></div></div>'+
 '<div class="split report-toolbar"><div class="report-switch" aria-label="Rapor görünümü"><button type="button" id="listMode">Kayıt listesi</button><button type="button" id="chartMode">Grafikler</button><button type="button" id="compareMode">Personel karşılaştırma</button><button type="button" id="regionMode">Bölge analizi</button></div>'+
 '<div id="pageSizeControl">'+field("Sayfa başına kayıt",'<select id="reportSize"><option>50</option><option>100</option><option>250</option></select>')+'</div></div>'+
 '<div id="jobTable"></div><div id="jobPager" class=pagination></div></section>';
 const ids=[["fStart","start"],["fEnd","end"],["fOp","op"],["fDist","dist"],["fName","name"],["fText","text"]];
 ids.forEach(([id,key])=>$("#"+id).oninput=e=>{jobFilter[key]=e.target.value;jobsPage=0;results()});
 $("#clearLookup").onclick=()=>{$("#fText").value="";f.text="";jobsPage=0;results();$("#fText").focus()};
 function reportDates(range){
  Object.assign(f,range);$("#fStart").value=f.start;$("#fEnd").value=f.end;jobsPage=0;results()
 }
 $("#scopeYear").onclick=()=>reportDates(yearRange());
 $("#scopeAll").onclick=()=>reportDates({start:"",end:""});
 $("#xRead").onclick=()=>toast("Gerçek dosya içe aktarma denemede kapalı.");
 $("#reportSize").value=reportSize;
 $("#reportSize").onchange=e=>{reportSize=Number(e.target.value);jobsPage=0;results()};
 $("#listMode").onclick=()=>{reportMode="list";results()};
 $("#chartMode").onclick=()=>{reportMode="charts";results()};
 $("#compareMode").onclick=()=>{reportMode="comparison";results()};
 $("#regionMode").onclick=()=>{reportMode="region";results()};
 function results(){
  const matchSearch=searchMatchFn(f.text);
  $("#clearLookup").disabled=!f.text;
  const rowIndex=new Map(db.jobs.map((row,index)=>[row,index]));
  const result=db.jobs.filter(j=>
   (!f.start||iso(j[0])>=f.start)&&(!f.end||(iso(j[0])&&iso(j[0])<=f.end))&&
   (!f.op||same(j[5],f.op))&&(!f.dist||same(j[1],f.dist))&&(reportMode==="comparison"||!f.name||j.slice(6,9).some(x=>same(x,f.name)))&&
   (!matchSearch||matchSearch(j)));
  const opNames=new Set(db.operations.filter(o=>o.daily).map(o=>norm(o.name)));
  const yev=result.filter(j=>opNames.has(norm(j[5]))).length;
  const changes=result.reduce((n,j)=>n+(numbers().meta.get(j)?.credited.filter(Boolean).length||0),0);
  $("#jobStats").textContent=tr.format(result.length)+" havale · "+tr.format(yev)+" yevmiyeli kayıt · "+tr.format(changes)+" atama iş yüküne eklendi";
  $("#scopeYear").setAttribute("aria-pressed",String(f.start===yearRange().start&&f.end===yearRange().end));
  $("#scopeAll").setAttribute("aria-pressed",String(!f.start&&!f.end));
  $("#listMode").setAttribute("aria-pressed",String(reportMode==="list"));
  $("#chartMode").setAttribute("aria-pressed",String(reportMode==="charts"));
  $("#compareMode").setAttribute("aria-pressed",String(reportMode==="comparison"));
  $("#regionMode").setAttribute("aria-pressed",String(reportMode==="region"));
  $("#fName").disabled=reportMode==="comparison";
  $("#pageSizeControl").hidden=reportMode!=="list";
  if(reportMode==="comparison"){
   $("#jobPager").innerHTML="";
   renderComparison(result);
  }else if(reportMode==="region"){
   $("#jobPager").innerHTML="";
   renderRegion(result);
  }else if(reportMode==="charts"){
   $("#jobTable").innerHTML=reportCharts(result,yev);
   $("#jobPager").innerHTML="";
   if($("#chartPeriod")){
    $("#chartPeriod").value=reportPeriod;
    $("#chartPeriod").onchange=e=>{reportPeriod=e.target.value;results();$("#chartPeriod").focus()};
    $("#chartRole").value=chartRole;
    $("#chartRole").onchange=e=>{chartRole=e.target.value;results();$("#chartRole").focus()};
   }
  }else{
   const lim=Math.max(0,Math.ceil(result.length/reportSize)-1);
   jobsPage=Math.min(jobsPage,lim);
   const start=jobsPage*reportSize,end=Math.min(start+reportSize,result.length);
   $("#jobTable").innerHTML=result.length?table([...jobHeaders,""],jobRows(result.slice(start,end)).map((row,i)=>row.slice(0,-5)+'<td><div class="recordControls"><button type="button" data-record-index="'+rowIndex.get(result[start+i])+'">Detay / düzelt</button><button type="button" data-remove-record="'+rowIndex.get(result[start+i])+'">Kaldır</button></div></td></tr>')):"<p>Sonuç bulunamadı.</p>";
   $("#jobPager").innerHTML=result.length?'<button id="prev" '+(jobsPage?"":"disabled")+'>Önceki</button><span>'+tr.format(start+1)+'–'+tr.format(end)+' / '+tr.format(result.length)+'</span><button id="next" '+(jobsPage<lim?"":"disabled")+'>Sonraki</button>':"";
   if(result.length){
    $("#prev").onclick=()=>{jobsPage--;results()};
    $("#next").onclick=()=>{jobsPage++;results()};
   }
  }
  $("#jobTable").onclick=e=>{
   const rm=e.target.closest("[data-remove-record]");
   if(rm){removeRecord(Number(rm.dataset.removeRecord));return}
   const button=e.target.closest("[data-record-index]");
   if(button)openRecordDetail(Number(button.dataset.recordIndex));
  };
  $("#xWrite").onclick=()=>exportDemoExcel(result); $("#csv").onclick=()=>exportFiltered(result);
 }
 redrawReport=results;
 results();
}

let staffSort="status",staffRole="",staffQuery="",averageGroup="available";
const dec2=new Intl.NumberFormat("tr-TR",{maximumFractionDigits:2});
const compareName=(a,b)=>a.name.localeCompare(b.name,"tr")||a.role-b.role;
function byReady(a,b){return Number(available(b))-Number(available(a))}
let lastPaid;
function paidAssignments(op="",period="year",day=yearDay()){
 const key=JSON.stringify([op,period,day]);
 if(lastPaid?.jobs===db.jobs&&lastPaid?.ops===db.operations&&lastPaid.key===key)return lastPaid.map;
 const types=numbers().types,map=new Map();
 const prefix=period==="month"?day.slice(0,7)+"-":day.slice(0,4)+"-";
 for(const j of annualStats(day.slice(0,4)).rows){
  if(!types.get(norm(j[5]))||(op&&!same(j[5],op))||(prefix&&!iso(j[0]).startsWith(prefix)))continue;
  for(let i=0;i<3;i++)if(credited(j,i))inc(map,personKey(i,j[i+6]))
 }
 lastPaid={jobs:db.jobs,ops:db.operations,key,map};return map
}
function loadPrefs(){
 const p=db.isTakipAyarlar?.yukGorunumu;
 return {priority:p?.priority!==false,layout:p?.layout==="one"?"one":"split",period:p?.period==="month"?"month":"year"}
}
// İş yükünde atama geçmişi personel listesinden bağımsızdır.
// Ayrılan veya unvanı değişen personeli sadece rapora ekle.
function workloadRoster(records,roleIds,op,day,fees){
 const people=new Map();
 function member(s){
  const key=personKey(s.role,s.name);
  if(!people.has(key))people.set(key,{s,key,assignments:[],repeats:[]});
  return people.get(key)
 }
 for(const s of db.staff)if(roleIds.includes(s.role)&&str(s.name))member(s);
 let hidden=0,visibleRecords=0;
 for(const j of records){
  const meta=numbers().meta.get(j);
  let shown=false;
  for(let role=0;role<3;role++){
   const name=str(j[6+role]);
   if(!name||meta.duplicateSlot[role])continue;
   if(!roleIds.includes(role)){hidden++;continue}
   shown=true;
   const person=member({name,role,archivedRole:true,active:false});
   person.assignments.push(j);
   if(meta.again[role])person.repeats.push(j)
  }
  if(shown)visibleRecords++
 }
 const rows=[...people.values()].map(p=>{
  const {s,key}=p,cap=capInfo(s.name,op,day);
  const status=s.archivedRole?"Eski personel kaydı":availability(s,op,day);
  return {...p,status,cap,paid:fees.get(key)||0,count:op?cap.kind:cap.all,...jobLoad(s,op)}
 });
 return {rows,hidden,visibleRecords}
}
function workloadLinks(r){
 if(!r.assignments.length)return "";
 const link=(kind,list,caption)=>'<button type="button" data-assigned="'+kind+'" aria-label="'+html(r.s.name+" · "+list.length+" "+caption+' göster')+'">'+tr.format(list.length)+' '+caption+'</button>';
 return '<span class="assignmentLinks">'+link("all",r.assignments,"atama")+(r.repeats.length?' · '+link("repeat",r.repeats,"tekrar"):"")+'</span>'
}
async function showAssigned(r,onlyRepeat){
 const list=onlyRepeat?r.repeats:r.assignments;
 const perPage=30,total=list.length;
 const title=r.s.name+" · "+workYear+(onlyRepeat?" · Tekrarlar":" · Tüm atamalar");
 let start=0;
 while(total){
  const end=Math.min(start+perPage,total);
  const body=list.slice(start,end).map(j=>{
   const info=numbers().meta.get(j),i=r.s.role;
   const positive=info.credited[i],again=info.again[i];
   const fee=positive&&numbers().types.get(norm(j[5]));
   const note=(again?"Tekrar · ":"")+(positive?"+1 iş":"+0 iş")+(fee?" · Yevmiyeli":"");
   return '<div class="assignedRow"><strong>'+html(dateText(j[0])+" · "+str(j[5]))+'</strong><span>'+html(note)+'</span><div>'+
    html(j.slice(1,5).filter(str).join(" / "))+(again?' · İlk havale '+html(dateText(info.first[i][0])):"")+'</div></div>'
  }).join("");
  const buttons=[["cancel","Kapat"]];
  if(start)buttons.push(["prev","Önceki"]);
  if(end<total)buttons.push(["next","Sonraki",true]);
  buttons.push(["csv","Tüm listeyi indir"]);
  const answer=await modal('<h2>'+html(title)+'</h2><p>'+tr.format(start+1)+'–'+tr.format(end)+' / '+tr.format(total)+' atama</p><div class="drill-records">'+body+'</div>',buttons);
  if(answer==="next"&&end<total){start=end;continue}
  if(answer==="prev"&&start){start=Math.max(0,start-perPage);continue}
  if(answer==="csv")exportFiltered(list,"Atamalar_"+workYear+".csv");
  return
 }
}
function loadCard(id,title,source,priority,op){
 const order=ordering(id),rows=orderList(source,order,priority);
 const mixed=id==="loadAll";
 const h=(k,name,desc)=>orderHeader(id,order,k,name,desc);
 const header=h("name","Personel","Personel adı")+(mixed?h("role","Unvan","Unvan"):"")+h("real","İş","Gerçek iş sayısı")+h("paid","Yevmiye","Yevmiyeli iş sayısı")+h("base","Başlangıç","Başlangıç yükü")+h("total","Toplam","Dağıtım toplamı")+h("count",workloadDay()===today()?"Bugün":dateText(workloadDay()).slice(0,5),"Günlük iş sayısı · "+dateText(workloadDay()));
 const headerbar='<div class="groupTools"><h3>'+html(title)+' <small>'+rows.length+'</small></h3>'+orderTools(id,title,order)+'</div>';
 const body=rows.map(r=>{
  const {s,status,cap}=r;
  const person='<td class="workerName"><strong>'+html(s.name)+'</strong>'+workloadLinks(r)+'<span class="rowAvailability '+(available(status)?"ready":"busy")+'">'+html(status)+(status==="Limit dolu"?' · '+html(cap.reason):"")+'</span></td>';
  const values=["real","paid","base","total"].map(k=>'<td class="workNum'+(order.key===k?" activeValue":"")+'" data-value="'+k+'">'+tr.format(r[k])+'</td>').join("");
  const daily='<td data-value="count" class="workNow'+(order.key==="count"?" activeValue":"")+'" title="'+html(capText(cap,op))+'">'+(op?cap.kind+(cap.limit?"/"+cap.limit:"")+'<small>Genel '+cap.all+(cap.general?"/"+cap.general:"")+'</small>':cap.all+(cap.general?"/"+cap.general:""))+'</td>';
  return '<tr data-worker="'+html(personKey(s.role,s.name))+'" data-state="'+html(status)+'">'+person+(mixed?td(roles[s.role]):"")+values+daily+'</tr>'
 }).join("");
 return '<section class="personGrid workCard" data-sort-panel="'+id+'">'+headerbar+'<div class="orderScroll" data-position="'+id+'"><table aria-label="'+html(title+' iş yükü')+'"><thead><tr>'+header+'</tr></thead><tbody>'+
 (body||'<tr><td colspan="'+(mixed?7:6)+'" class="emptyStat">Bu unvanda personel yok.</td></tr>')+'</tbody></table></div></section>'
}
function loadView(){
 const kinds=reportOps();
 if(loadOperation&&!kinds.some(o=>same(o,loadOperation)))loadOperation="";
 $("#view").innerHTML='<section class="card loadCard"><div class="filters">'+
 field("İşlem türü",select("loadOp",kinds,loadOperation,"Tümü"))+
 field("Unvan",'<select id="loadRole"><option value="">Mühendis ve tekniker</option><option value="all">Tüm unvanlar</option>'+roles.map((r,i)=>'<option value="'+i+'">'+r+'</option>').join("")+'</select>')+
 field("Görünüm",'<select id="loadLayout"><option value="split">Yan yana</option><option value="one">Tek liste</option></select>')+
 field("Yevmiye dönemi",'<select id="loadPeriod"><option value="year">'+workYear+' yılı</option><option value="month">'+(workYear===calendarYear()?"Bu ay":"Ocak "+workYear)+'</option></select>')+
 field("Günlük durum tarihi",input("loadDay","date",workloadDay(),'min="'+workYear+'-01-01" max="'+workYear+'-12-31"'))+'</div>'+
 '<div class="split loadControls"><label class="rowCheck"><input type="checkbox" id="loadPriority">Dağıtıma uygunlar üstte</label><div class="buttonSet"><button type="button" data-limits>Günlük limitler</button><button id="editWork" type="button">Başlangıç yükünü düzenle</button></div></div>'+
 '<div id="loadInfo" class="hint"></div><div id="loadTable"></div></section>';
 const root=$("#loadTable");
 $("#loadRole").value=loadRole;
 function sync(){
  const prefs=loadPrefs();
  $("#loadLayout").value=prefs.layout;$("#loadPeriod").value=prefs.period;$("#loadPriority").checked=prefs.priority
 }
 sync();
 $("#loadDay").onchange=e=>{
  const val=e.target.value;
  if(!val||!e.target.validity.valid||val.slice(0,4)!==workYear){e.target.value=workloadDay();toast("Günlük durum için "+workYear+" yılından bir gün seçin.");return}
  viewDay=val;show()
 };
 $("#loadOp").onchange=e=>{loadOperation=e.target.value;show()};
 $("#loadRole").onchange=e=>{loadRole=e.target.value;show()};
 async function keepView(){
  const next={priority:$("#loadPriority").checked,layout:$("#loadLayout").value,period:$("#loadPeriod").value};
  if(!await saveDisplay({yukGorunumu:next}))sync();
  show()
 }
 for(const key of ["loadLayout","loadPeriod","loadPriority"])$("#"+key).onchange=keepView;
 $("#editWork").onclick=()=>{if(loadOperation&&activeOperation(loadOperation))chosenOp=loadOperation;go("staff")};
 function show(){
  const day=workloadDay(),op=loadOperation,{period,layout,priority}=loadPrefs(),fees=paidAssignments(op,period,day);
  $("#loadPeriod").options[1].textContent=day.slice(0,7)===today().slice(0,7)?"Bu ay":new Date(day+"T12:00:00").toLocaleDateString("tr-TR",{month:"long",year:"numeric"});
  const roleIds=loadRole==="all"?[0,1,2]:loadRole===""?[0,1]:[Number(loadRole)];
  const records=annualStats().rows.filter(row=>!op||same(row[5],op));
  const {rows,hidden,visibleRecords}=workloadRoster(records,roleIds,op,day,fees);
  const sum=k=>rows.reduce((n,r)=>n+r[k],0);
  const assignments=rows.reduce((n,r)=>n+r.assignments.length,0);
  const repeated=rows.reduce((n,r)=>n+r.repeats.length,0);
  const repeatedPaid=rows.reduce((n,r)=>n+r.repeats.filter(j=>numbers().types.get(norm(j[5]))).length,0);
  const when=period==="month"?new Date(day+"T12:00:00").toLocaleDateString("tr-TR",{month:"long",year:"numeric"}):workYear+" yılı";
  const included=!excludeRepeats(workYear);
  const repeatNote=repeated?'<b>'+tr.format(repeated)+' tekrar atama</b> '+(included?'iş yüküne dahil. Bunların '+tr.format(repeatedPaid)+' tanesi yevmiyeli.':'kayıtlı, iş yüküne ve yevmiyeye eklenmedi.'):"";
  $("#loadInfo").innerHTML='<div class="split"><strong>'+workYear+' · '+html(op||"Tüm işlemler")+' · '+tr.format(visibleRecords)+' havale · '+tr.format(assignments)+' atama</strong><span>'+dateText(day)+' · '+rows.length+' personelden '+rows.filter(r=>available(r.status)).length+' kişi uygun</span></div>'+
   '<div>'+tr.format(sum("real"))+' gerçek iş + '+tr.format(sum("base"))+' başlangıç yükü = <b>'+tr.format(sum("total"))+' dağıtım toplamı</b> · '+when+' · <b>'+tr.format(sum("paid"))+' yevmiyeli atama</b></div>'+
   '<div class="loadNote">'+(repeatNote?'<span>Yıl içinde '+repeatNote+'</span>':'<span>'+html(countRule(workYear))+'</span>')+
   (hidden?'<button id="loadShowAll" type="button">Diğer unvanlarda '+tr.format(hidden)+' atama daha · Tümünü göster</button>':"")+'</div>';
  if(hidden)$("#loadShowAll").onclick=()=>{loadRole="all";$("#loadRole").value=loadRole;show()};
  root.onclick=e=>{
   const action=e.target.closest("[data-assigned]");if(!action)return;
   const key=action.closest("[data-worker]")?.dataset.worker;
   const row=rows.find(r=>r.key===key);if(row)showAssigned(row,action.dataset.assigned==="repeat")
  };
  const combined=layout==="one"&&roleIds.length>1;
  root.className=combined||roleIds.length===1?"workColumns fullTable":"workColumns";
  root.innerHTML=combined?loadCard("loadAll","Personel",rows,priority,op):roleIds.map(i=>loadCard("load"+i,roleTitles[i],rows.filter(r=>r.s.role===i),priority,op)).join("")
 }
 wireOrders(root,show);
 show()
}

function staffList(){
 const status=new Map(db.staff.map(s=>[s,availability(s)])),paid=staffSort==="paid"?paidAssignments():null;
 return db.staff.toSorted((a,b)=>{
  const sa=status.get(a),sb=status.get(b);
  if(staffSort==="name")return compareName(a,b);
  if(staffSort==="reverse")return compareName(b,a);
  if(staffSort==="role")return roles[a.role].localeCompare(roles[b.role],"tr")||compareName(a,b);
  if(staffSort==="real")return jobLoad(b).real-jobLoad(a).real||compareName(a,b);
  if(staffSort==="paid")return (paid.get(personKey(b.role,b.name))||0)-(paid.get(personKey(a.role,a.name))||0)||compareName(a,b);
  if(staffSort==="load")return jobLoad(b).total-jobLoad(a).total||compareName(a,b);
  return byReady(sa,sb)||sa.localeCompare(sb,"tr")||compareName(a,b)
 })
}
function staffTools(){
 return '<div class="staffFilters">'+field("Sıralama",'<select id="staffSort"><option value="status">Uygunluk, sonra ad</option><option value="name">Ad · A → Z</option><option value="reverse">Ad · Z → A</option><option value="role">Unvan, sonra ad</option><option value="load">En çok iş yükü</option><option value="real">En çok gerçek iş</option><option value="paid">En çok yevmiye</option></select>')+
 field("Unvan",'<select id="staffRole"><option value="">Tümü</option>'+roles.map((r,i)=>'<option value="'+i+'">'+r+'</option>').join("")+'</select>')+
 field("Personel ara",input("staffQuery","search",staffQuery,'placeholder="Ad veya soyad"'))+'</div><div id="staffTable"></div>'
}
function wireStaffList(){
 $("#staffSort").value=staffSort;$("#staffRole").value=staffRole;
 function draw(keepPosition=false){
  const position=keepPosition?$("#staffTable .scroll")?.scrollTop||0:0;
  const staff=staffList().filter(s=>(staffRole===""||s.role===Number(staffRole))&&norm(s.name).includes(norm(staffQuery)));
  $("#staffCount").textContent=staff.length+" kişi";
  $("#staffTable").innerHTML=staff.length?table(["Personel","Unvan","Bugünkü durum",""],staff.map(s=>{
   const state=availability(s);
   const extra=staffSort==="paid"?(paidAssignments().get(personKey(s.role,s.name))||0)+" yevmiye":staffSort==="real"?jobLoad(s).real+" gerçek iş":staffSort==="load"?jobLoad(s).total+" toplam":"";
   return '<tr'+(staffValue(s)===chosenStaff?' class="personChosen"':'')+'><td>'+html(s.name)+(extra?'<small class="block">'+html(extra)+'</small>':'')+'</td>'+td(roles[s.role])+'<td>'+pill(state,available(state)?"good":"bad")+'</td><td><button type="button" data-staff="'+html(staffValue(s))+'">Seç</button></td></tr>'
  })):'<p class="muted">Eşleşen personel yok.</p>';
  if(position&&$("#staffTable .scroll"))$("#staffTable .scroll").scrollTop=position
 }
 $("#staffSort").onchange=e=>{staffSort=e.target.value;draw()};
 $("#staffRole").onchange=e=>{staffRole=e.target.value;draw()};
 $("#staffQuery").oninput=e=>{staffQuery=e.target.value;draw()};
 draw();return draw
}
function averageHTML(s,op){
 const group=averageGroup,role=s.role;
 const peers=db.staff.filter(p=>p.role===role&&(group==="all"||available(availability(p,op))));
 const own=jobLoad(s,op),mean=(list,key)=>list.length?list.reduce((a,b)=>a+b[key],0)/list.length:null;
 const loads=peers.map(p=>jobLoad(p,op)),realMean=mean(loads,"real"),totalMean=mean(loads,"total");
 const fmt=n=>n===null?"—":dec2.format(n);
 const target=totalMean===null?null:Math.max(0,Math.round(totalMean-own.real));
 const opList=ops(),ownAll=jobLoad(s),opAverage=mean(opList.map(k=>jobLoad(s,k)),"real");
 return '<div class="avgLine"><b>'+html(s.name)+'</b><span>'+html(roles[s.role])+'</span></div>'+
 '<div class="avgGrid"><div>Gerçek iş<b>'+fmt(own.real)+'</b></div><div>Başlangıç<b>'+fmt(own.base)+'</b></div><div>Toplam<b>'+fmt(own.total)+'</b></div></div>'+
 '<div class="avgLine"><b>Bu işlemde kişi başına</b><select id="peerGroup" aria-label="Ortalama grubu"><option value="available">Dağıtıma uygunlar</option><option value="all">Aynı unvandaki herkes</option></select></div>'+
 '<p class="muted">'+html(op)+' · '+peers.length+' '+roles[role].toLocaleLowerCase("tr-TR")+'</p>'+
 (peers.length?'<p>Ortalama gerçek iş <b>'+fmt(realMean)+'</b> · Başlangıç dahil <b>'+fmt(totalMean)+'</b></p><div class="avgLine"><span>Ortalamaya en yakın başlangıç yükü <b>'+fmt(target)+'</b></span><button type="button" id="useAverage">Değeri kullan</button></div>':'<p>Bu grupta ortalama hesaplanacak personel yok.</p>')+
 '<div id="projected" class="projection" aria-live="polite"></div>'+
 '<details class="avgDetail"><summary>Personelin diğer işlemleri ve ortalamalar</summary><p>Bu kişinin tüm işlemlerdeki gerçek işi <b>'+fmt(ownAll.real)+'</b>. Aktif işlem türü başına ortalaması <b>'+fmt(opAverage)+'</b>.</p>'+
 '<div class="avgTable">'+table(["İşlem","Kişi","Grup ort."],opList.map(kind=>{
  const sample=db.staff.filter(p=>p.role===role&&(group==="all"||available(availability(p,kind)))).map(p=>jobLoad(p,kind));
  return '<tr'+(same(kind,op)?' class="personChosen"':'')+'>'+td(kind)+td(fmt(jobLoad(s,kind).real),"num")+td(fmt(mean(sample,"real")),"num")+'</tr>'
 }))+'</div><small>Gerçek işler karşılaştırılır. Sıfır işi olanlar ortalamaya dahildir.</small></details>'
}
function drawAverage(s,op){
 const box=$("#bSummary"),number=$("#bValue");
 box.innerHTML=averageHTML(s,op);
 const own=jobLoad(s,op),group=db.staff.filter(p=>p.role===s.role&&(averageGroup==="all"||available(availability(p,op))));
 const mean=group.length?group.reduce((n,p)=>n+jobLoad(p,op).total,0)/group.length:null;
 $("#peerGroup").value=averageGroup;$("#peerGroup").onchange=e=>{averageGroup=e.target.value;drawAverage(s,op)};
 function show(){
  const n=Number(number.value);
  if(number.value===""||!number.validity.valid){$("#projected").textContent="Geçerli bir başlangıç adedi girin.";return}
  const diff=mean===null?null:own.real+n-mean;
  $("#projected").textContent="Yeni toplam "+tr.format(own.real+n)+(diff===null?"":Math.abs(diff)<0.005?" · Mevcut ortalamaya eşit":" · Mevcut ortalamanın "+dec2.format(Math.abs(diff))+(diff<0?" altında":" üzerinde"))
 }
 if($("#useAverage"))$("#useAverage").onclick=()=>{number.value=Math.max(0,Math.min(999999,Math.round(mean-own.real)));show();number.focus()};
 number.oninput=show;show()
}

let chosenStaff="", chosenOp="";
function staffValue(s){return s.role+"|"+s.name}
function staffView(){
 const staff=staffList();
 $("#view").innerHTML='<div class=cols><section class=card><div class=split><h2>Personel listesi</h2><span class=chip id="staffCount"></span></div>'+staffTools()+
 '</section><div><form class=card id="staffEdit"><h2>Personel ekle</h2><div class=formgrid>'+
 field("Ad ve soyad",input("sName","text","","placeholder=Örn.&#32;Mühendis&#32;1 required maxlength=12"))+
 field("Unvan",'<select id=sRole><option value=0>Mühendis</option><option value=1>Tekniker</option><option value=2>Kontrol</option></select>')+
 '</div><div class=actions><button class=primary>Ekle</button></div></form>'+
 '<form class=card id="baseEdit"><h2>Başlangıç yükü · '+workYear+'</h2><p class="muted">Bu değer sadece seçilen yıl için geçerlidir.</p><div class=stack>'+
 field("Personel",'<select id="bStaff"><option value="">Seçin</option>'+staff.map(s=>'<option value="'+html(staffValue(s))+'">'+html(s.name+" · "+roles[s.role])+'</option>').join("")+'</select>')+
 field("İşlem",select("bOp",ops(),chosenOp||loadOperation||ops()[0],"Seçin",true))+
 field("Başlangıç iş adedi",input("bValue","number","","min=0 max=999999 step=1 required"))+
 '<div id="bSummary" class=hint>Personel ve işlem seçin.</div></div>'+
 '<div class=actions><button class=primary id="bSave">Yükü kaydet</button><button type=button id="staffToggle">Aktif / pasif</button><button type=button id="dutyToggle">Sürekli görev</button><button type=button data-go="load">İş Yüküne git</button></div></form></div></div>';
 const redrawStaff=wireStaffList();
 $("#bStaff").value=chosenStaff;
 $("#staffEdit").onsubmit=async e=>{
  e.preventDefault();const name=str($("#sName").value),role=Number($("#sRole").value);
  if(!name)return;
  if(db.staff.some(s=>same(s.name,name)&&s.role===role)){toast("Bu personel zaten listede.");return}
  if(await change(n=>n.staff.push({name,role,active:true,duty:false}),"Personel eklendi.", "Personel eklendi · "+name)){chosenStaff=role+"|"+name;staffView()}
 };
 const selected=()=>db.staff.find(s=>staffValue(s)===$("#bStaff").value);
 function refresh(){
  const s=selected(),op=$("#bOp").value;chosenStaff=$("#bStaff").value;chosenOp=op;
  redrawStaff(true);
  const ok=s&&s.role<2&&op;
  $("#bSave").disabled=!ok;$("#bValue").disabled=!ok;$("#staffToggle").disabled=!s;$("#dutyToggle").disabled=!s;
  if(s){$("#staffToggle").textContent=s.active?"Pasif yap":"Aktif yap";$("#dutyToggle").textContent=s.duty?"Sürekli görevi kaldır":"Sürekli görevli yap"}
  if(!ok){$("#bValue").value="";$("#bSummary").textContent="Mühendis veya tekniker ve işlem seçin.";return}
  $("#bValue").value=jobLoad(s,op).base;
  drawAverage(s,op)
 }
 $("#bStaff").onchange=refresh;$("#bOp").onchange=refresh;
 $("#staffTable").onclick=e=>{const b=e.target.closest("[data-staff]");if(b){$("#bStaff").value=b.dataset.staff;refresh()}};
 async function toggle(field){const s=selected();if(!s)return;if(await change(n=>{const slot=n.staff.find(x=>staffValue(x)===staffValue(s));slot[field]=!slot[field]},"Personel durumu güncellendi.", (field==="active"?(s.active?"Personel pasife alındı":"Personel etkinleştirildi"):(s.duty?"Sürekli görev kaldırıldı":"Sürekli görev tanımlandı"))+" · "+s.name))staffView()}
 $("#staffToggle").onclick=()=>toggle("active");$("#dutyToggle").onclick=()=>toggle("duty");
 $("#baseEdit").onsubmit=async e=>{
  e.preventDefault();const s=selected(),op=$("#bOp").value,base=Number($("#bValue").value);
  if(!s||s.role>1||!op||!Number.isInteger(base)||base<0||base>999999)return;
  if(await change(n=>{const i=n.loads.findIndex(r=>same(r[0],s.name)&&r[1]===s.role&&same(r[2],op)&&baseYear(r)===workYear);const r=[s.name,s.role,op,base,workYear];if(i<0)n.loads.push(r);else n.loads[i]=r},workYear+" başlangıç yükü kaydedildi.", "Başlangıç yükü · "+workYear+" · "+s.name+" / "+op+" = "+base)){loadOperation=op;refresh()}
 };
 refresh();
}
function leaveView(){
 const dates=db.leave.map((l,i)=>({l,i})).toSorted((a,b)=>iso(b.l[1]).localeCompare(iso(a.l[1])));
 $("#view").innerHTML='<div class=cols><form class=card id="leaveForm"><h2>İzin veya geçici görev ekle</h2><div class=formgrid>'+
 field("Personel",select("lName",staffNames(),"","Seçin",true))+
 field("Tür",'<select id=lType><option>İzin</option><option>Geçici görev</option></select>')+
 field("İlk gün",input("lFrom","date",today(),"required"))+field("Son gün (dahil)",input("lTo","date",today(),"required"))+
 field("Vekil",select("lDeputy",staffNames(),"","İsteğe bağlı"))+
 '</div><p class=hint>Personel, son günün ertesi günü yeniden değerlendirilir.</p><button class=primary>Takvime ekle</button></form>'+
 '<section class=card><h2>İzin ve görev kayıtları</h2>'+table(["Personel","Tür","Başlangıç","Son gün","Vekil",""],dates.map(({l,i})=>"<tr>"+td(l[0])+td(l[4])+td(dateText(l[1]))+td(dateText(l[2]))+td(l[3])+'<td><button data-remove="'+i+'">Kaldır</button></td></tr>'))+'</section></div>';
 $("#lFrom").onchange=()=>{if($("#lTo").value<$("#lFrom").value)$("#lTo").value=$("#lFrom").value};
 $("#leaveForm").onsubmit=async e=>{
  e.preventDefault();const [ad,from,to,vekil,type]=["lName","lFrom","lTo","lDeputy","lType"].map(x=>$("#"+x).value);
  if(!ad||!from||!to||to<from||same(ad,vekil)){toast("Tarih aralığını ve vekil seçimini kontrol edin.");return}
  if(db.leave.some(l=>same(l[0],ad)&&iso(l[1])<=to&&iso(l[2])>=from)){toast("Bu personelin seçilen tarihlerde çakışan kaydı var.");return}
  if(await change(n=>n.leave.push([ad,from,to,vekil,type]),"Takvim kaydı eklendi.", type+" eklendi · "+ad+" / "+dateText(from)+"–"+dateText(to)))leaveView();
 };
 $("#view").onclick=async e=>{
  const b=e.target.closest("[data-remove]");if(!b)return;
  if(await modal("<h2>Takvim kaydı kaldırılsın mı?</h2>",[cancel,["ok","Kaldır",true]])==="ok"){
   if(await change(n=>n.leave.splice(Number(b.dataset.remove),1),"Takvim kaydı kaldırıldı.", "Takvim kaydı kaldırıldı · "+db.leave[Number(b.dataset.remove)][0]))leaveView()
  }
 };
}
function settings(){
 $("#view").innerHTML='<section id="limitsCard" class="card"><div><h2>Günlük iş limitleri</h2><p id="limitSummary" class="muted">'+html(limitSummary())+'</p></div><button type="button" data-limits class="primary">Günlük limitler</button></section><div class=cols><section class=card><h2>Yedek ve arşiv</h2><p class=muted>Bu deneme yalnızca kurgusal bilgilerle çalışır. Ortak liste herkese açıktır. Gerçek veri girmeyin.</p><div class=actions>'+
 '<button class=primary id="backup">JSON yedeği indir</button><button type=button id="connectSettings">Kayıt bağlantısı</button>'+
 '</div><div class=actions><button id="special18">18 Uygulaması CSV</button><button id="specialTop">Toplulaştırma CSV</button><button id="teamData">Ekipler CSV</button></div></section>'+
 '<section class=card><h2>İşlem ve ilçe listesi</h2><form id="opAdd" class=formgrid>'+
 field("Yeni işlem türü",input("opName","text","","placeholder=İşlem&#32;1 required maxlength=8"))+
 field("Yevmiye",'<select id=opDaily><option value=0>Yevmiyesiz</option><option value=1>Yevmiyeli</option></select>')+
 '<div class=full><button class=primary>İşlem ekle</button></div></form><hr><form id="distAdd" class=formgrid>'+
 field("Yeni ilçe",input("distName","text","","placeholder=İlçe&#32;1 required maxlength=7"))+
 '<div class=actions><button>İlçe ekle</button></div></form></section></div>'+
 '<section class=card><h2>Otomatik yedekler</h2><p class=muted>Ortak kayıtlardaki her değişiklik GitHub sürüm geçmişinde saklanır. Tarayıcı denemeleri bu geçmişe girmez.</p><a href="https://github.com/bekirdosya-lgtm/is-dagitim-demo/commits/demo-data/data/records.json" target="_blank" rel="noopener noreferrer">Ortak kayıt geçmişini aç</a></section>'+


 '<section class=card><h2>Mahalle yönetimi</h2><form id="mahCatalogForm" class=formgrid>'+
 field("İlçe",select("catalogDist",districtNames(),"","İlçe seçin",true))+
 field("Yeni mahalle adı",input("catalogName","text","","placeholder=Mahalle&#32;1 required maxlength=10 autocomplete=off"))+
 '<div class=full><button class=primary>Mahalle ekle</button></div></form><div id="catalogPlaces" class="catalog-places"></div></section>'+
 '<section class=card><h2>İşlem türlerini yönet</h2><p class=muted>Kaldırılan işlemler yeni havale listesinden çıkar. Önceki kayıtları sorgulayabilirsiniz.</p>'+
 table(["İşlem türü","Yevmiye","Durum",""],db.operations.toSorted((a,b)=>Number(Boolean(a.archived))-Number(Boolean(b.archived))||a.name.localeCompare(b.name,"tr")).map(o=>
  "<tr>"+td(o.name)+td(o.daily?"Yevmiyeli":"Yevmiyesiz")+"<td>"+pill(o.archived?"Kaldırıldı":"Aktif",o.archived?"bad":"good")+
  '</td><td><button type=button data-operation="'+html(o.name)+'">'+(o.archived?"Geri al":"Kaldır")+'</button></td></tr>'))+'</section>';
 $("#connectSettings").onclick=connectionPanel; $("#backup").onclick=()=>download("Deneme-"+today()+".json",JSON.stringify(publicData(db)),"application/json");
 const archived=(which,label)=>download(label+".csv",csv(db.archive?.[which]??[]),"text/csv;charset=utf-8");
 $("#special18").onclick=()=>archived("18 Uygulaması","18_Uygulamasi_Excel_Arsiv");
 $("#specialTop").onclick=()=>archived("Toplulaştırma","Toplulastirma_Excel_Arsiv");
 $("#teamData").onclick=()=>download("Ekipler.csv",csv(db.teams??[]),"text/csv;charset=utf-8");
 $("#opAdd").onsubmit=async e=>{e.preventDefault();const name=str($("#opName").value),daily=$("#opDaily").value==="1";
  if(!name){toast("İşlem adı girin.");return}
  const existing=db.operations.find(o=>same(o.name,name));
  if(existing){toast(existing.archived?"Bu işlem kaldırılmış. Listeden geri alabilirsiniz.":"Bu işlem zaten listede.");return}
  if(await change(n=>n.operations.push({name,daily}),"İşlem eklendi.", "İşlem eklendi · "+name))settings()
 };
 const catalogDist=$("#catalogDist"),catalogName=$("#catalogName"),catalogPlaces=$("#catalogPlaces");
 function renderCatalog(){
  if(!catalogDist.value){catalogPlaces.textContent="Mahalleleri görmek için ilçe seçin.";return}
  const names=neighborhoodNames(catalogDist.value);
  catalogPlaces.innerHTML=names.length
   ?'<p class=muted>'+names.length+' mahalle</p><div class="catalog-tags">'+names.map(n=>pill(n)).join("")+'</div>'
   :'<p class=muted>Bu ilçede henüz mahalle yok.</p>';
 }
 catalogDist.onchange=renderCatalog;
 $("#mahCatalogForm").onsubmit=async e=>{
  e.preventDefault();
  if(await addNeighborhood(catalogDist.value,catalogName.value)){catalogName.value="";renderCatalog();catalogName.focus()}
 };
 renderCatalog();


 $("#view").onclick=async e=>{
  const button=e.target.closest("[data-operation]");
  if(!button)return;
  const operation=db.operations.find(o=>same(o.name,button.dataset.operation));
  if(!operation)return;
  const archived=!operation.archived;
  if(archived){
   const ans=await modal("<h2>İşlem yeni havalelerden kaldırılsın mı?</h2><p>"+html(operation.name)+"</p><p>Bu işlemle açılmış eski kayıtları sorgulamaya devam edebilirsiniz.</p>",[cancel,["ok","İşlemi kaldır",true]]);
   if(ans!=="ok")return;
  }
  if(await change(next=>{next.operations.find(o=>same(o.name,operation.name)).archived=archived},
   archived?"İşlem yeni havale listesinden kaldırıldı.":"İşlem yeniden yeni havale listesine eklendi.", (archived?"İşlem kaldırıldı":"İşlem geri alındı")+" · "+operation.name))settings();
 };
 $("#distAdd").onsubmit=async e=>{e.preventDefault();const name=str($("#distName").value);
  if(!name||db.districts.some(x=>same(x,name))){toast("İlçe boş veya zaten listede.");return}
  if(await change(n=>n.districts.push(name),"İlçe eklendi.", "İlçe eklendi · "+name))settings()
 };
}
document.addEventListener("click",e=>{const b=e.target.closest("[data-go]");if(b){$("#view").onclick=null;go(b.dataset.go)}});
function stamp(d=new Date()){
 const part=n=>String(n).padStart(2,"0");
 return d.getFullYear()+"-"+part(d.getMonth()+1)+"-"+part(d.getDate())+"_"+part(d.getHours())+part(d.getMinutes())+part(d.getSeconds())
}
let seenDate=today();
function refreshCalendar(){
 const now=today();
 if(now===seenDate||document.hidden||!localFile.active||localFile.saving||localFile.closed||$("#dialog").open)return;
 if(["staff","settings","leave"].includes(page))return;
 const was=seenDate;seenDate=now;$("#today").textContent=dateText(now);
 if(workYear!==was.slice(0,4))return;
 if(page==="new"&&$("#jDate")&&(draft().slice(1).some(Boolean)||$("#jDate").value!==was)){
  syncYearBar();toast("Gün değişti. Açık formun havale tarihi korundu.");return
 }
 formDay="";viewDay="";
 if(workYear!==calendarYear())setYear(calendarYear());
 else if(["home","load","new"].includes(page))go(page)
}
setInterval(refreshCalendar,30000);
document.addEventListener("visibilitychange",refreshCalendar);
const recordFields=["Tarih","İlçe","Mahalle","Ada","Parsel","İşlem","Mühendis","Tekniker","Kontrol","Açıklama"];

function historyRecord(row){
 const name=(i)=>html(str(row[i])||"—");
 return '<div class="hint history-entry"><strong>'+html(dateText(row[0]))+' · '+name(5)+'</strong>'+
  '<div>Mühendis '+name(6)+' · Tekniker '+name(7)+(str(row[8])?' · Kontrol '+name(8):'')+'</div>'+
  (row[9]?'<div class="record-note">'+name(9)+'</div>':"")+'</div>';
}
function duplicateToday(rows,draft){
 const day=iso(draft[0]);
 return day?rows.find(row=>iso(row[0])===day):null;
}
async function confirmHavaleRepeat(draft, rows){
 const outside=jobYear(draft)!==calendarYear();
 const saveLabel=outside?jobYear(draft)+" yılına kaydet":"Havaleyi kaydet";
 if(!rows.length){
  if(!outside)return true;
  const body='<h2>Havale yılını kontrol edin</h2><p>Bugün '+dateText(today())+'. Bu havalenin tarihi <strong>'+html(dateText(draft[0]))+'</strong>.</p>'+
   ''+impactHTML(draft,rows)+'<p>'+html(draft[5])+' · '+html(draft.slice(1,5).filter(Boolean).join(" / "))+'</p>';
  return await modal(body,[["cancel","Forma dön",false],["ok",saveLabel,true]])==="ok"
 }
 const latest=duplicateToday(rows,draft)||rows.find(j=>iso(j[0])<=iso(draft[0]))||rows.at(-1);
 const sameDay=iso(latest[0])===iso(draft[0]);
 const identical=sameDay&&[6,7,8].every(i=>same(latest[i],draft[i]));
 const title=identical?"Aynı gün aynı bilgilerle havale var":sameDay?"Aynı gün bu işlem için havale var":"Aynı parsel ve işlem bulundu";
 const body='<h2>'+title+'</h2>'+(outside?'<p class="hint warning">Bugün '+dateText(today())+'. Havale '+html(jobYear(draft))+' yılına kaydedilecek.</p>':"")+'<p>'+html(draft[5])+' · '+html(dateText(draft[0]))+'</p>'+repeatPanel(draft,rows)+
  (latest[9]?'<p class="record-note">'+html(latest[9])+'</p>':"")+
  '<p class="hint">Bu havale ayrı bir kayıt olarak saklanır. Önceki kayıtlar korunur.</p>';
 return await modal(body,[cancel,["ok",saveLabel,true]])==="ok";
}
function savedImpact(row){
 const info=numbers().meta.get(row);
 if(!info?.day)return '<p class="hint warning">Geçerli tarih bulunamadığı için yıllık yüke dahil edilmedi.</p>';
 const details=row.slice(6,9).map((name,i)=>!str(name)?"":'<div class="impactLine"><span>'+html(roles[i]+" · "+name)+'</span><b class="'+(credited(row,i)?"":"zero")+'">'+
  (info.duplicateSlot[i]?"Aynı havalede ikinci görev · +0":(info.again[i]?"Tekrar · ":"")+info.year+(credited(row,i)?" · +1":" · +0")+(info.again[i]?" · İlk havale "+html(dateText(info.first[i][0])):""))+'</b></div>').join("");
 return details?'<div class="hint"><strong>İş yükü</strong>'+details+'</div>':""
}
function recordDetailHTML(row){
 const changed=Array.isArray(row[10])?row[10].filter(event=>event&&Array.isArray(event.fields)&&event.fields.every(Array.isArray)):[];
 const fields=recordFields.slice(0,9).map((name,i)=>'<div><dt>'+html(name)+'</dt><dd>'+html((i===0?dateText(row[i]):str(row[i]))||"—")+'</dd></div>').join("");
 const audit=changed.length?'<h3 class="record-audit-title">Düzeltme geçmişi</h3><div class="record-audit">'+changed.slice().reverse().map(event=>
  '<details><summary>'+html(new Date(event.at).toLocaleString("tr-TR"))+' · '+html(event.fields.length)+' alan değişti</summary>'+
  '<ul>'+event.fields.map(([i,before,after])=>'<li><strong>'+html(recordFields[i])+':</strong> '+html(i===0?dateText(before):str(before)||"—")+' → '+html(i===0?dateText(after):str(after)||"—")+'</li>').join("")+'</ul></details>'
 ).join("")+'</div>':"";
 return '<h2>Havale detayı</h2><dl class="record-detail">'+fields+'</dl>'+savedImpact(row)+
  evrakDetail(row)+audit;
}

function editRecordHTML(draft){
 const list=(id,items,selected,prompt)=>select(id,sorted(unique([...items,selected])),selected,prompt);
 const districts=list("eDist",districtNames(),draft[1],"İlçe seçin");
 const operations=list("eOp",reportOps(),draft[5],"İşlem seçin");
 return '<h2>Havaleyi düzelt</h2><p class="muted">Değişiklikler kaydın geçmişinde görünecek.</p><div class="formgrid">'+
 field("Tarih",input("eDate","date",iso(draft[0]),'required min="1000-01-01" max="9999-12-31"'))+field("İşlem türü",operations)+field("İlçe",districts)+
 field("Mahalle",input("eMah","text",draft[2],"list=ePlaces autocomplete=off")+'<datalist id="ePlaces"></datalist>')+
 field("Ada",input("eAda","text",draft[3]))+field("Parsel",input("ePar","text",draft[4]))+
 field("Mühendis",list("eEng",staffNames(0),draft[6],"Seçim yok"))+
 field("Tekniker",list("eTech",staffNames(1),draft[7],"Seçim yok"))+
 field("Kontrol",list("eControl",staffNames(2),draft[8],"Seçim yok"))+evrakField("eEvrak",evrakParts(draft[9]).number)+
 '<div class="full">'+field("Açıklama",'<textarea id="eNote" readonly placeholder="Denemede açıklama alanı kapalı">'+html(evrakParts(draft[9]).note)+'</textarea>')+'</div></div>';
}
async function openRecordDetail(index){
 const row=db.jobs[index];
 if(!row)return;
 const original=JSON.stringify(row);
 const answer=await modal(recordDetailHTML(row),[["cancel","Kapat"],["remove","Kaldır"],["edit","Düzelt",true]]);
 if(answer==="remove"){await removeRecord(index,row);return}
 if(answer!=="edit")return;
 let values=row.slice(0,10);
 for(;;){
  const editing=modal(editRecordHTML(values),[cancel,["ok","Düzeltmeyi kaydet",true]]);
  const suggestions=()=>{
   $("#ePlaces").innerHTML=neighborhoodNames($("#eDist").value).map(n=>'<option value="'+html(n)+'"></option>').join("");
  };
  $("#eDist").onchange=()=>{$("#eMah").value="";suggestions()};
  suggestions();
  if(await editing!=="ok")return;
  values=["eDate","eDist","eMah","eAda","ePar","eOp","eEng","eTech","eControl","eNote"].map(id=>str($("#"+id).value));
  const refOriginal=evrakParts(row[9]);
  const number=str($("#eEvrak").value),note=$("#eNote").value;
  values[9]=number===refOriginal.number&&note===refOriginal.note.replace(/\r\n?/g,"\n")?row[9]:writeEvrak(number,note);
  if(!values[0]||!values[5]){
   await modal("<h2>Tarih ve işlem gerekli</h2><p>Kaydı düzeltmek için iki alanı da doldurun.</p>",[confirm]);
   continue;
  }
  // Preserve original cell types and date notation for fields the user did not touch.
  for(let i=0;i<10;i++)if((i===0?iso(row[i]):str(row[i]))===values[i])values[i]=row[i];
  const diff=values.flatMap((value,i)=>value===row[i]?[]:[[i,row[i],value]]);
  if(!diff.length){toast("Kayıtta değişiklik yok.");return}
  if(JSON.stringify(db.jobs[index])!==original){toast("Kayıt listesi değişti. Kaydı yeniden açın.");return}
  if(!canAssign(values,row)){await modal("<h2>Günlük limit dolu</h2><p>"+html($("#toast").textContent)+"</p>",[confirm]);continue}
  if(diff.some(([i])=>i<9)){
   const matches=matchingRows(values,row);
   if(matches.length&&await modal("<h2>Aynı parsel ve işlem için havale var</h2>"+repeatPanel(values,matches,false,row),[cancel,["ok","Düzeltmeye devam et",true]])!=="ok")continue;
  }
  if(JSON.stringify(db.jobs[index])!==original){toast("Kayıt listesi değişti. Kaydı yeniden açın.");return}
  const saved=await change(next=>{
   const log=Array.isArray(next.jobs[index][10])?next.jobs[index][10]:[];
   next.jobs[index]=[...values,[...log,{at:new Date().toISOString(),fields:diff}]];
  },"Havale düzeltildi.","Havale düzeltildi · "+[values[5],values[1],values[2],values[3],values[4]].filter(Boolean).join(" / "));
  if(saved&&page==="jobs"){syncYearBar();redrawReport()}
  return;
 }
}


let compareSelected=new Set(), regionLevel="district";
let compareNameFilter="", compareRoleFilter="", comparePickerOpen=false;
const operationSort=(a,b)=>a.localeCompare(b,"tr");
const reportCSVHeaders=["Tarih","İlçe","Mahalle","Ada","Parsel","İşlem","Mühendis","Tekniker","Kontrol","Açıklama"];
function exportFiltered(rows, filename="Havale_Raporu.csv"){
 download(filename,csv([reportCSVHeaders,...rows.map(j=>[dateText(j[0]),...j.slice(1,10)])]),"text/csv;charset=utf-8");
}
async function reportDrill(label,rows){
 const visible=rows.slice(0,50);
 const heading="<h2>"+html(label)+"</h2><p>"+tr.format(rows.length)+" kayıt"+(rows.length>50?" · İlk 50 gösteriliyor":"")+"</p>";
 const body=rows.length?'<div class="drill-records">'+visible.map(historyRecord).join("")+'</div>':"<p>Bu seçimde kayıt yok.</p>";
 const answer=await modal(heading+body,rows.length?[["cancel","Kapat"],["ok","Bu kayıtları CSV indir",true]]:[["cancel","Kapat"]]);
 if(answer==="ok")exportFiltered(rows,"Secili_Havaleler.csv");
}

// Populate the embedded offline report template, preserving its styles and numeric totals.
const comparisonModel="UEsDBBQAAAAIAIYCkV3FkVXq0AAAAC8BAAAPAAAAeGwvd29ya2Jvb2sueG1sjc9BbsIwEAXQq1izb5xAhUIUhw2bqrveYJqMiYXticam9W04A3eAe1WlVdl2N/pf+nrT70rw6oMkOY4GmqoGRXHkycWDgVO2Ty3shr50nyzHd+ajKsHH1BUDc85Lp3UaZwqYKl4oluAtS8CcKpaDTosQTmkmysHrVV1vdEAX4Xvvnqa/S0UMZOAV5Xa+Xjzezvl6kYCg7vXLZKABJZ2bDLw1uKo37Xbdjtv1M1oLvyj5D4qtdSPteTwFivlHJeQxO45pdksCpYdeP4T68fzwBVBLAwQUAAAACACGApFdRTRcps8CAACtIAAADQAAAHhsL3N0eWxlcy54bWzlWl1vmzAU/SvIfd3KV4AsKq22tEh76cv6sFcHDLF0sZFxOtJfP4GBkKxd280oNMkL11f4+Bxy7jWSubqpcjAeiSgpZyGyLy1kEBbzhLIsRBuZfp6jm+uralHKLZAfa0KkUeXAykUVorWUxcI0y3hNclxe8oKwKoeUixzL8pKLzCwLQXBS1tNyMB3L8s0cU4ZqRLbJo1yWRsw3TIbIHiQNdfmehMixLGQoyCVPSIguPl1cWMgwr6/MHqOemXK2A/NRl2q4PxmPGEJk2828asFwTlRqiQVQyTu8bkZ3Xan7ewC/BYg5cGGIbBWiqP09Aw10JehL0H+Q2sN0bS/wvfdiHtK19dE9hHaeg7a+eLfeTO+TsAM3mL0Rsw2UHyhA74e58gMFqK8FlpIIFlEAo40ftgUJEeOM9Ijtza9OygTe2o737nklB5ooXtlyT7HvBjPlNHNvvib8u3nkRO54+Nbcj/xgPPzl7d3ybjYe/qBAxsG3Ij965fm0QePkFRcJEQeNUiXrCEgqVXUImq3bUPJCBSsuJc9VnFCccYahXbmD6MNmtZgA/Kib/c/0YMkqHfTlpiuzPqQAbaig2oFaaAjZLTFAd4N/ha/S3TpvAnBeAsBFAdv7Tb4iImo2m1q0ykacDUcUYDf61oA1479SsM+FQjP+CjRjOdk5B3cJ45fAxQOpFJRyR5VOn/YjEZLG9b4TEyaJQB9VyJoL+sSZrKXUjQPpkDYoMPdI7nbOhYL2ApsGbQ0unIaQsQtsdiR3u+dCQXuBTYO2BhdOQ8iwwDopekvMO5K/Z+dCQXuJTYO2BhdOQ8goe9j0pI3TPfwjla53LhS0d49p0NbgwmkIGfsNODi+u0+bwpgFFpxKgQUnVmDT6x0at+fp/W//K649Fj3VV6s9eadnzZfkfVRzmv2Zzt4J0sH5UZ836mPcEN3XSmD/FGd4WlQ2w92HB9e/AVBLAwQUAAAACACGApFd+lwBWQMDAADaDQAAEwAAAHhsL3RoZW1lL3RoZW1lMS54bWy9V9tymzAU/BVG7w03c/OEZBLHbh/SaafJD8ggQI0QHkmOnb/vIG4CjOM0duwHS2LP2UXnsMLXt/ucaK+IcVzQEJhXBtAQjYoY0zQEW5F888HtzTWciwzlSKMwRyFYZFB8//0MtH1OKJ/DEGRCbOa6zqMM5ZBfFRtE9zlJCpZDwa8KluoxgztM05zolmG4eg4xBW3eJUE5ooKXCxFhT9EBsvJa/GKWP/yNLwjTXiEJwQ7TuNg9o70AGoFcLAgLgSE/QNNvrvU2ioiJYCVwJT9NYB0Rv1gykKXrNtJYWv7M7BgkgogxcOmX3y6jRMAoQrSWo4JNxzV8qwErqGp4IHvgmfYgQGGwxwyBe2/N+gESVQ1n4xtdBcsHpx8gUdXQGQXcGdZ9YPcDJKoauqOA2fLOs5b9AInKCKYvY7jr+b7bwFtMUpAfB/GB6xreQ4PvYLrSalUCKnqN9ytJcIRk3+Xwb8FWBRWyylBgqom3DUpgVDYoJHjNsPaI00xIHjhH8B1AxI8C9AFnjum7Ao5QHyFt6ToGXd0MuTW5mHwkE0zIk3gj6JFLcbwgOF5hQuRERrWl2GQLwhrCHjBlsBvzOlXKtU3BQ2CAyVzSQTAV1ZrrNU89nJNt/rOI66Y3WzuAcw5Fd8FwFJ9oGeQs5aqGEneyDs+e0NHRDXXYJ+qQd3KyEN/8sJDgqBBdKQ/BVIPlKeHMarvlESQoLgtWJ+iV9SwlDmZTd2R9dmtPKDHPYIyavMaUkqlm67rwDEVWpHj+YSVBMCGk3KpLFFkf2wGh/Zm2K/m95u7+yyw2jIsHyLMKJy+15ytVaALD+QIaq9yZy9Howz1ESYIiMbHSTR+5qLMcvPxZdDkptgKxpyzeaWuyZX9gHALHMx0DaDHmoimAFmPWtc/4/aJbh2STwdrJew9thZfjllMRK+UMpffnteJ1ujrLcfV+1MC1puzWm34SL3A+Bsq5pPhH4H/UUyurPPexqepQ5U0arT0hz76Q0XZd+XWGOmzZ0mOb1zE5G/yBalZu/gFQSwMEFAAAAAgAhgKRXQ0euehlAAAAcwAAABQAAAB4bC9zaGFyZWRTdHJpbmdzLnhtbAXBUQrDIAwA0KtI/mfcPsaQ2p5F2rQKJhaTDY+/95ZtcnM/Glq7JHj6AI5k70eVK8HXzscHtnWZUdXc5CYaZ4JidkdE3QtxVt9vksnt7IOzqe/jQr0H5UMLkXHDVwhv5FwFHK5/UEsDBBQAAAAIAIYCkV2wOwh/sgIAAPYHAAAYAAAAeGwvd29ya3NoZWV0cy9zaGVldDEueG1slZVNbtswEIWvQnDVLmpZkiUHQuQgcdGmQAIETdquGWskEaZIgaR/2svkCs2mq+zs3Ksgact2IgvJyhqSb+Z7pDk8PVtWDM1BKip4iv1eHyPgE5FRXqR4pvNPJ/hsdLpMFkJOVQmg0bJiXCXLFJda14nnqUkJFVE9UQNfViwXsiJa9YQsPFVLIJmVVcwL+v3Yqwjl2CS0oz8pLNRBhFQpFl8lza4oB5XiPkam9L0QUzP9LTNDRlETDuj3bc2oTnGEkRb1FeR6DIyl+DzGiEw0ncMN4ZDie6G1qMw8RkoTDSnOpfgDHCNvdOrt1T+MdmxfrK0biTLIyYzp72JxCbQodYr9yGZZJhPBrGAiGKqo2U6MKrK0vwua6TLFgxijkmYZcGttMlNaVL/cnL9L4+TBRh408uDkHfJwIw/fIfd2Lqztz0QTE0ixQNIuMo7DwVbc7IE9k4lZc+5jpNyRpFhpaWfmoxuQSnBgaErk88P6kZHnB71+lBVR60dTd+6qN3kumjxeMzbeH/Ms1h5d4OiCYRddYDP4/Rd4l2ROGCBNJC0pmgO6X/1jBbSC7VLskR0MvkIL34IWtqOt/z4/MKgMlBKymLUyhW1MYSfTwDFFYRfTwKWIjjDp1ZNcPbUSHVFer55K4BlVbaLxEdEdTDmdgjzQvDIUbTY57jIU2QrBy02+EzUjVasRpzD/eZ1i17zy0e2P6w8XcXIx/GhW5y6J3+rpqH4cJ+MO/St/8eb2BV3+Yucvbj+wVoNOEkZ7gMe8tC7td2MP34I9dIn9d2BvJHEHyxa7danfir1t/9vOV4EswLwqtik2EZKQm16XmJZkr9zLqSAxPaF1KkzM1XR38jB/TQq4JrKgXCEGuU5xvzfESLoNs99a1PYrwsg9a9uoBJKBNFGIUS6EbgJXqXnCR/8BUEsDBBQAAAAAAIYCkV0S7TodKAEAACgBAAALAAAAX3JlbHMvLnJlbHPvu788P3htbCB2ZXJzaW9uPSIxLjAiIGVuY29kaW5nPSJ1dGYtOCI/PjxSZWxhdGlvbnNoaXBzIHhtbG5zPSJodHRwOi8vc2NoZW1hcy5vcGVueG1sZm9ybWF0cy5vcmcvcGFja2FnZS8yMDA2L3JlbGF0aW9uc2hpcHMiPjxSZWxhdGlvbnNoaXAgVHlwZT0iaHR0cDovL3NjaGVtYXMub3BlbnhtbGZvcm1hdHMub3JnL29mZmljZURvY3VtZW50LzIwMDYvcmVsYXRpb25zaGlwcy9vZmZpY2VEb2N1bWVudCIgVGFyZ2V0PSIveGwvd29ya2Jvb2sueG1sIiBJZD0iUjkwODUzZTdiZWE5ZTQzODQiIC8+PC9SZWxhdGlvbnNoaXBzPlBLAwQUAAAACACGApFdbcspKRIBAADyAgAAGgAAAHhsL19yZWxzL3dvcmtib29rLnhtbC5yZWxztZJLTsMwEIavYnlP7MQmj6ppN2zYll7AscdJVD8i24X0bCw4EldAFIQSxIJNN7P4R/r0za95f33b7mdr0DOEOHrX4jyjGIGTXo2ub/E56bsa73fbAxiRRu/iME4Rzda42OIhpWlDSJQDWBEzP4GbrdE+WJFi5kNPJiFPogdSUFqSsGTgNRMdLxP8h+i1HiU8eHm24NIfYBLTxUDE6ChCD6nFZDbfWTZbg9GjavGh60otGeNFLTte3iuMyM2E0gAW1j7X6GvmCyslK9VRxmnVcC5Yc0urOIgA6imF0fW/21qulqXVkuqaVbyrFC+L/JZ6Lz6c4gCQ1mo/8ecBAGnZXi4KWtYNq2XDuND6qkdWn7v7AFBLAwQUAAAACACGApFdjYLZqRYBAABTAwAAEwAAAFtDb250ZW50X1R5cGVzXS54bWytk0FOwzAQRa8SeYtqpywQQkm7ALaABBewnEli1R5bnmlIz8aCI3EFVAdFgJAi1G48m/F7/y/m4+292o7eFQMksgFrsZalKABNaCx2tdhzu7oW2031cohAxegdUi165nijFJkevCYZIuDoXRuS10wypE5FbXa6A3VZllfKBGRAXvGRITbVHbR677i4Hxlw0o7eieJ22juqaqFjdNZotgHVgM0vySq0rTXQBLP3gCwpJtAN9QDsncxTem3xIoPVn84Ejv4n/WolE7i8Q72NNCseB0jJNlA86cQP2kMt1OgU8cEByTM3zNAlNffgYXrXJwfImMWyvU7QPHOy2J2983f2UpDXkHb5I6k8Tu//M8zMn4OofCKbT1BLAQIUAxQAAAAIAIYCkV3FkVXq0AAAAC8BAAAPAAAAAAAAAAAAAACkgQAAAAB4bC93b3JrYm9vay54bWxQSwECFAMUAAAACACGApFdRTRcps8CAACtIAAADQAAAAAAAAAAAAAApIH9AAAAeGwvc3R5bGVzLnhtbFBLAQIUAxQAAAAIAIYCkV36XAFZAwMAANoNAAATAAAAAAAAAAAAAACkgfcDAAB4bC90aGVtZS90aGVtZTEueG1sUEsBAhQDFAAAAAgAhgKRXQ0euehlAAAAcwAAABQAAAAAAAAAAAAAAKSBKwcAAHhsL3NoYXJlZFN0cmluZ3MueG1sUEsBAhQDFAAAAAgAhgKRXbA7CH+yAgAA9gcAABgAAAAAAAAAAAAAAKSBwgcAAHhsL3dvcmtzaGVldHMvc2hlZXQxLnhtbFBLAQIUAxQAAAAAAIYCkV0S7TodKAEAACgBAAALAAAAAAAAAAAAAACkgaoKAABfcmVscy8ucmVsc1BLAQIUAxQAAAAIAIYCkV1tyykpEgEAAPICAAAaAAAAAAAAAAAAAACkgfsLAAB4bC9fcmVscy93b3JrYm9vay54bWwucmVsc1BLAQIUAxQAAAAIAIYCkV2NgtmpFgEAAFMDAAATAAAAAAAAAAAAAACkgUUNAABbQ29udGVudF9UeXBlc10ueG1sUEsFBgAAAAAIAAgAAwIAAIwOAAAAAA==";
function excelLabel(n){
 let s="";for(;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s
}
async function comparisonWorkbook(selected,groups,totals,filters){
 ensureX(selected.length&&selected.length<16384,"Excel sütun sınırı aşıldı.");
 const bytes=Uint8Array.from(atob(comparisonModel),ch=>ch.charCodeAt(0)),parts=await readExcelZip(bytes);
 const path="xl/worksheets/sheet1.xml",sheet=xParse(asXML(parts.get(path))),root=sheet.documentElement;
 const node=(tag,text)=>{const el=sheet.createElementNS(root.namespaceURI,"x:"+tag);if(text!=null)el.textContent=text;return el};
 const source=xTag(sheet,"sheetData")[0],templates=Array.from(source.children),lastCol=excelLabel(1+selected.length);
 const cols=xTag(sheet,"cols")[0];cols.lastElementChild.remove();cols.lastElementChild.setAttribute("max",selected.length+1);
 const pane=xTag(sheet,"pane")[0];pane.setAttribute("xSplit","1");pane.setAttribute("topLeftCell","B6");pane.setAttribute("activePane","bottomRight");
 Array.from(xTag(sheet,"mergeCell")).forEach((m,i)=>m.setAttribute("ref","A"+(i+1)+":"+lastCol+(i+1)));
 source.replaceChildren();
 function row(index,pattern,values,height=0){
  const template=templates[pattern-1],out=template.cloneNode(false);
  out.setAttribute("r",index);if(height)out.setAttribute("ht",height);
  values.forEach((v,i)=>{
   const col=excelLabel(i+1),c=template.children[Math.min(1,i)].cloneNode(false);
   c.setAttribute("r",col+index);
   if(typeof v==="number"){
    c.setAttribute("t","n");
    if(index===5&&groups.length)c.append(node("f","SUM("+col+"6:"+col+(5+groups.length)+")"));
    c.append(node("v",String(v)))
   }else{
    const val=String(v??"");
    ensureX(!/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(val)&&val.length<=32767,"Raporda Excel’e yazılamayan metin var.");
    c.setAttribute("t","inlineStr");
    const inner=node("is");inner.append(node("t",xToken(val)));c.append(inner)
   }
   out.append(c)
  });
  source.append(out)
 }
 const period=filters.start||filters.end?(filters.start?dateText(filters.start):"Başlangıçtan")+" – "+(filters.end?dateText(filters.end):"Son kayda kadar"):"Tüm tarihler";
 const line1=period+"   •   "+(filters.dist||"Tüm ilçeler")+"   •   "+selected.length+" personel";
 const line2=(filters.op||"Tüm işlemler")+(filters.text?"   •   Arama “"+filters.text+"”":"")+"   •   Rapor "+dateText(today());
 const lines=str=>Math.min(400,Math.max(27,17*Math.ceil(str.length/(38+19*selected.length))+6));
 row(1,1,["Personel karşılaştırması · İlk atamalar"]);row(2,2,[line1],lines(line1));row(3,3,[line2],lines(line2));
 const labels=selected.map(p=>p.name+"\n"+roles[p.role]);
 row(4,4,["İşlem türü",...labels],Math.min(400,Math.max(53,...selected.map(p=>18*(1+Math.ceil(p.name.length/21))+8))));
 row(5,5,["Toplam",...selected.map(p=>totals.get(p.key).length)]);
 groups.forEach((g,i)=>row(i+6,6+i%2,[g.label,...selected.map(p=>g.cells.get(p.key)?.length||0)],Math.min(400,Math.max(32,17*Math.ceil(g.label.length/36)+6))));
 const xml=new XMLSerializer().serializeToString(sheet);
 ensureX(xTag(xParse(xml),"row").length===groups.length+5,"Excel satırları doğrulanamadı.");
 parts.set(path,enc.encode(xml));
 return makeZip([...parts],"")
}
async function downloadComparison(selected,groups,total,filter){
 const button=$("#compareXlsx");button.disabled=true;
 try{
  const file=await comparisonWorkbook(selected,groups,total,filter);
  download("Personel_Karsilastirma_"+stamp()+".xlsx",file,"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  toast("Seçilen "+selected.length+" personelin Excel raporu hazırlandı.")
 }catch(e){toast("Excel raporu hazırlanamadı. "+localError(e))}
 finally{if(button.isConnected)button.disabled=!compareSelected.size}
}

function renderComparison(rows){
 const panel=$("#jobTable");
 const people=new Map();
 function addPerson(role,name){
  if(!str(name))return;
  const key=role+"|"+norm(name);
  if(!people.has(key))people.set(key,{key,role,name:str(name)});
 }
 for(const s of db.staff)addPerson(s.role,s.name);
 for(const j of db.jobs)for(let i=0;i<3;i++)addPerson(i,j[6+i]);
 const roster=[...people.values()].sort((a,b)=>a.role-b.role||operationSort(a.name,b.name));
 const chosen=()=>roster.filter(p=>compareSelected.has(p.key));
 panel.innerHTML='<section class="analysis-panel"><div class="split"><h2>Personel karşılaştırma</h2><div class="buttonSet"><span class="muted" id="compareCount"></span><button id="compareXlsx" type="button" class="primary" disabled>Karşılaştırmayı Excel’e aktar</button></div></div>'+
  '<p class="muted">Birden çok personel seçin. 2026 ve öncesinde tüm atamalar, 2027’den itibaren aynı kişiye aynı iş için yalnızca ilk atama sayılır. Başlangıç yükleri hariçtir.</p>'+
  '<details class="compare-picker"><summary>Personel seç</summary><div class="compare-pick-body"><div class="filters">'+
  field("İsim ara",input("compareSearch","search"))+
  field("Unvan",'<select id="compareRole"><option value="">Tümü</option>'+roles.map((value,i)=>'<option value="'+i+'">'+html(value)+'</option>').join("")+'</select>')+
  '<button type="button" id="compareClear">Seçimi temizle</button></div><div class="compare-picks" id="comparePicks"></div></div></details>'+
  '<div id="compareMatrix"></div></section>';
 const picks=$("#comparePicks"), matrix=$("#compareMatrix");
 $("#compareSearch").value=compareNameFilter;
 $("#compareRole").value=compareRoleFilter;
 const picker=panel.querySelector(".compare-picker");
 picker.open=comparePickerOpen;
 picker.ontoggle=()=>{comparePickerOpen=picker.open};
 function fillPicks(){
  const search=norm($("#compareSearch").value),role=$("#compareRole").value;
  const filtered=roster.filter(p=>(role===""||Number(role)===p.role)&&(!search||norm(p.name).includes(search)));
  picks.innerHTML=filtered.length?filtered.map(p=>
   '<label class="compare-option"><input type="checkbox" value="'+html(p.key)+'"'+(compareSelected.has(p.key)?" checked":"")+'>'+
   '<span>'+html(p.name)+' <small>'+html(roles[p.role])+'</small></span></label>').join(""):"<p>Personel bulunamadı.</p>";
 }
 function fillMatrix(){
  const selected=chosen(), groups=new Map(), total=new Map(selected.map(p=>[p.key,[]])), drill=[];
  $("#compareCount").textContent=selected.length+" personel seçili";
  panel.querySelector(".compare-picker summary").textContent=selected.length?"Personel seç · "+selected.length+" seçili":"Personel seç";
  $("#compareXlsx").disabled=!selected.length;$("#compareXlsx").onclick=null;
  if(!selected.length){matrix.innerHTML='<p class="hint">Karşılaştırmaya başlamak için personel seçin.</p>';return}
  for(const j of rows){
   for(const p of selected)if(credited(j,p.role)&&same(j[6+p.role],p.name)){
    const label=str(j[5])||"İşlem belirtilmemiş", key=norm(label);
    if(!groups.has(key))groups.set(key,{label,cells:new Map()});
    const cell=groups.get(key).cells;
    if(!cell.has(p.key))cell.set(p.key,[]);
    cell.get(p.key).push(j);
    total.get(p.key).push(j);
   }
  }
  function clickable(list,label){
   if(!list.length)return td("0","num");
   const ix=drill.push({label,rows:list})-1;
   return '<td class="num"><button type="button" class="report-drill" data-compare-drill="'+ix+'">'+tr.format(list.length)+'</button></td>';
  }
  const headers=["İşlem",...selected.map(p=>p.name+" · "+roles[p.role])];
  const totalRow='<tr class="compare-total">'+td("Toplam")+selected.map(p=>clickable(total.get(p.key),p.name+" · "+roles[p.role]+" · Tüm işlemler")).join("")+"</tr>";
  const body=[...groups.values()].sort((a,b)=>operationSort(a.label,b.label)).map(g=>"<tr>"+td(g.label)+
   selected.map(p=>clickable(g.cells.get(p.key)??[],p.name+" · "+roles[p.role]+" · "+g.label)).join("")+"</tr>");
  matrix.innerHTML=table(headers,[totalRow,...body]);
  const currentFilters={...jobFilter},exportGroups=[...groups.values()].sort((a,b)=>operationSort(a.label,b.label));
  $("#compareXlsx").onclick=()=>downloadComparison(selected,exportGroups,total,currentFilters);
  matrix.onclick=e=>{
   const b=e.target.closest("[data-compare-drill]"), item=b&&drill[Number(b.dataset.compareDrill)];
   if(item)reportDrill(item.label,item.rows);
  };
 }
 $("#compareSearch").oninput=e=>{compareNameFilter=e.target.value;fillPicks()};
 $("#compareRole").onchange=e=>{compareRoleFilter=e.target.value;fillPicks()};
 $("#compareClear").onclick=()=>{compareSelected.clear();fillPicks();fillMatrix()};
 picks.onchange=e=>{
  const input=e.target;
  if(input.type!=="checkbox")return;
  if(input.checked)compareSelected.add(input.value);else compareSelected.delete(input.value);
  fillMatrix();
 };
 fillPicks();fillMatrix();
}

function renderRegion(rows){
 const panel=$("#jobTable");
 panel.innerHTML='<section class="analysis-panel"><div class="split"><h2>Bölge analizi</h2>'+
  field("Bölge düzeyi",'<select id="regionLevel"><option value="district">İlçeye göre</option><option value="neighborhood">Mahalleye göre</option></select>')+'</div>'+
  '<p class="muted">İşlem ve bölge eşleşmeleri, filtredeki kayıt sayısına göre çoktan aza sıralanır.</p><div id="regionResults"></div></section>';
 $("#regionLevel").value=regionLevel;
 const target=$("#regionResults");
 function fill(){
  const neighborhoods=regionLevel==="neighborhood", map=new Map();
  for(const row of rows){
   const op=str(row[5])||"İşlem belirtilmemiş",district=str(row[1])||"İlçe belirtilmemiş";
   const mah=neighborhoods?(str(row[2])||"Mahalle belirtilmemiş"):"";
   const key=JSON.stringify([op,district,mah].map(norm));
   if(!map.has(key))map.set(key,{op,district,mah,rows:[]});
   map.get(key).rows.push(row);
  }
  const ranks=[...map.values()].sort((a,b)=>b.rows.length-a.rows.length||operationSort(a.district,b.district)||operationSort(a.mah,b.mah)||operationSort(a.op,b.op));
  if(!ranks.length){target.innerHTML='<p class="hint">Bu filtrelerle eşleşen kayıt yok.</p>';return}
  const max=ranks[0].rows.length;
  const headers=["İşlem","İlçe",...(neighborhoods?["Mahalle"]:[]),"Havale"];
  target.innerHTML=table(headers,ranks.map((g,i)=>"<tr>"+td(g.op)+td(g.district)+(neighborhoods?td(g.mah):"")+
   '<td class="num regional-count"><button type="button" class="report-drill" data-region-drill="'+i+'">'+tr.format(g.rows.length)+'</button>'+
   '<div class="chart-track" aria-hidden="true"><div style="width:'+100*g.rows.length/max+'%"></div></div></td></tr>'));
  target.onclick=e=>{
   const b=e.target.closest("[data-region-drill]"), item=b&&ranks[Number(b.dataset.regionDrill)];
   if(item)reportDrill([item.op,item.district,item.mah].filter(Boolean).join(" · "),item.rows);
  };
 }
 $("#regionLevel").onchange=e=>{regionLevel=e.target.value;fill()};
 fill();
}

// Standard ZIP archive, UTF-8, stored entries. No external library or network access.
const enc=new TextEncoder();
const crcTable=Array.from({length:256},(_,n)=>{let v=n;for(let i=0;i<8;i++)v=(v&1)?(v>>>1)^0xedb88320:v>>>1;return v>>>0});
function crc32(bytes){let crc=-1;for(let i=0;i<bytes.length;i++)crc=crcTable[(crc^bytes[i])&255]^(crc>>>8);return (crc^-1)>>>0}
function makeZip(entries,prefix="İş Dağıtım/"){
 let offset=0,centralSize=0;const segments=[],central=[],now=new Date(),tm=(now.getHours()<<11)|(now.getMinutes()<<5)|(now.getSeconds()>>1),dt=((now.getFullYear()-1980)<<9)|((now.getMonth()+1)<<5)|now.getDate();
 if(entries.length>=65535)throw Error('Dosya sayısı çok fazla. Çalışma klasörünü tümüyle kopyalayın.');
 for(const [path,value] of entries){
  const name=enc.encode(prefix+path),data=typeof value==='string'?enc.encode(value):value,crc=crc32(data),size=data.length;
  if(offset+size>1500000000)throw Error('Arşiv boyutu çok büyük. Klasörün tamamını kopyalayın.');
  const header=(centralDir)=>{
   const start=centralDir?46:30,arr=new Uint8Array(start+name.length),v=new DataView(arr.buffer);let i=0;
   const w=x=>{v.setUint16(i,x,true);i+=2},l=x=>{v.setUint32(i,x,true);i+=4};
   l(centralDir?0x02014b50:0x04034b50);if(centralDir)w(20);w(20);w(0x800);w(0);w(tm);w(dt);l(crc);l(size);l(size);w(name.length);w(0);
   if(centralDir){w(0);w(0);w(0);l(0);l(offset)}
   arr.set(name,start);return arr
  };
  const local=header(false),cd=header(true);segments.push(local,data);central.push(cd);centralSize+=cd.length;offset+=local.length+data.length
 }
 const end=new Uint8Array(22),view=new DataView(end.buffer);view.setUint32(0,0x06054b50,true);view.setUint16(8,entries.length,true);view.setUint16(10,entries.length,true);view.setUint32(12,centralSize,true);view.setUint32(16,offset,true);
 return new Blob([...segments,...central,end],{type:'application/zip'})
}
const xText=new TextDecoder("utf-8",{fatal:true});
const asXML=bytes=>xText.decode(bytes);
const xmlEscape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('\r','&#13;');
function ensureX(ok,msg="Excel dosyasının yapısı desteklenmiyor."){if(!ok)throw Error(msg)}
function xParse(text){
 ensureX(!/<!DOCTYPE|<!ENTITY/i.test(text),"Bu dosyada desteklenmeyen bir XML bildirimi var.");
 const out=new DOMParser().parseFromString(text,"application/xml");
 ensureX(!out.querySelector("parsererror"),"Excel içindeki XML verisi okunamadı.");return out
}
function xTag(node,key){return node.getElementsByTagNameNS("*",key)}
function xVal(node,key){return xTag(node,key)[0]?.textContent}
function xString(node){return Array.from(node.children).map(n=>n.localName==="t"?n.textContent:n.localName==="r"?xVal(n,"t")||"":"").join("").replace(/_x([0-9a-f]{4})_/gi,(_,v)=>String.fromCharCode(parseInt(v,16)))}
async function readExcelZip(raw){
 const view=new DataView(raw.buffer,raw.byteOffset,raw.length),u16=i=>view.getUint16(i,true),u32=i=>view.getUint32(i,true);
 ensureX(raw.length>22&&raw.length<=80*1024*1024&&u32(0)===0x04034b50,"Dosya okunamadı. Şifrelenmemiş .xlsm veya .xlsx dosyası seçin.");
 let p=raw.length-22;
 for(;p>=Math.max(0,raw.length-65557);p--)if(u32(p)===0x06054b50&&p+22+u16(p+20)===raw.length)break;
 ensureX(p>=Math.max(0,raw.length-65557),"Excel dosyası eksik veya bozuk.");
 const count=u16(p+10);let off=u32(p+16),total=0;
 ensureX(count>0&&count<=2500&&!u16(p+4)&&!u16(p+6));
 const files=new Map();
 for(let i=0;i<count;i++){
  ensureX(off+46<=p&&u32(off)===0x02014b50);
  const method=u16(off+10),flag=u16(off+8),crc=u32(off+16),size=u32(off+20),len=u32(off+24);
  const nl=u16(off+28),name=asXML(raw.subarray(off+46,off+46+nl)),base=u32(off+42);
  ensureX(name&&!name.includes("\\")&&!name.startsWith("/")&&!name.split("/").includes("..")&&!files.has(name)&&!name.includes("\0"));
  ensureX(!(flag&1)&&[0,8].includes(method)&&base+30<=off&&u32(base)===0x04034b50);
  const pos=base+30+u16(base+26)+u16(base+28);
  ensureX(pos+size<=off&&(total+=len)<=130*1024*1024&&len<=70*1024*1024,"Excel dosyası çok büyük veya bozuk.");
  let bytes=raw.subarray(pos,pos+size);
  if(method===8){
   let reader;
   try{reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader()}
   catch{throw Error("Excel aktarımı için güncel Edge veya Chrome kullanın.")}
   const output=new Uint8Array(len);let k=0;
   for(;;){const {done,value}=await reader.read();if(done)break;if(k+value.length>len){await reader.cancel();throw Error("Geçersiz sıkıştırılmış veri.")}output.set(value,k);k+=value.length}
   ensureX(k===len);bytes=output
  }
  ensureX(bytes.length===len&&crc32(bytes)===crc,"Excel dosyasının bütünlük kontrolü başarısız oldu.");
  files.set(name,bytes);off+=46+nl+u16(off+30)+u16(off+32)
 }
 ensureX(files.has("xl/workbook.xml")&&files.has("xl/_rels/workbook.xml.rels")&&files.has("[Content_Types].xml"));
 return files
}
function xToken(v){return String(v??"").replace(/_x([0-9A-Fa-f]{4})_/g,"_x005F_x$1_")}
async function removeRecord(index,row=db.jobs[index]){
 if(!row||db.jobs[index]!==row||localFile.saving)return;
 const msg=trialOnly?"Bu tarayıcıdaki örnek kayıt kaldırılacak.":"Örnek kayıt ortak listeden kaldırılacak.";
 const title=recordDetailHTML(row).replace("Havale detayı","Havale kaldırılsın mı?");
 const answer=await modal(title+'<p class="hint warning">'+msg+'</p>',[cancel,["delete","Kaydı sil"]]);
 if(answer!=="delete")return;
 if(db.jobs[index]!==row){toast("Kayıt listesi değişti. Lütfen havaleyi yeniden açın.");return}
 const ok=await change(next=>{next.jobs.splice(index,1)},"Havale kaldırıldı.","Havale kaldırıldı · "+[dateText(row[0]),row[5],row[1],row[2],row[3],row[4]].filter(v=>str(v)).join(" / "));
 if(ok&&page==="jobs")redrawReport()
}
function managerView(){
 const year=String(workYear),first=year+"-01-01",last=year+"-12-31";
 const startDay=workloadDay(),empty="(Belirtilmemiş)";
 const format=n=>tr.format(n),percent=n=>n.toLocaleString("tr-TR",{maximumFractionDigits:1,minimumFractionDigits:1});
 const paid=j=>!!numbers().types.get(norm(j[5]));
 const keyOf=(j,i)=>norm(j[i])||"",label=(j,i)=>str(j[i])||empty;
 const parts=["Günlük","Haftalık","Aylık","Yıllık"];
 let day=startDay.slice(0,4)===year?startDay:yearDay(),period=3,dist=null,mah=null,sort="weight",dir=-1;
 const root=$("#view");
 root.innerHTML='<div id="mgr"><section class="card mgTop"><div class="mgTools">'+
 field("Rapor tarihi",input("mgDay","date",day,'min="'+first+'" max="'+last+'"'))+
 field("İşlem türü",select("mgOp",reportOps(),"","Tüm işlemler"))+
 '<button type="button" data-weights>İşlem katsayıları</button><button type="button" id="mgReset">Sıfırla</button><button type="button" class="primary" id="mgCsv">Özeti indir · CSV</button></div>'+
 '<div id="mgPeriods" aria-label="Dönem seçimi"></div><div class="mgFlex mgInfo"><span id="mgCaption"></span><button type="button" id="mgRecords" class="mgLink">Havaleleri gör</button></div></section>'+
 '<div class="mgRegions"><section class="card"><div class="mgFlex"><h2>İlçe yoğunluğu</h2><button type="button" class="mgLink" id="mgAllDist">Tüm ilçeler</button></div><p id="mgDistNote"></p><div class="mgRanks" id="mgDist"></div></section>'+
 '<section class="card"><div class="mgFlex"><h2>Mahalle yoğunluğu</h2><button type="button" class="mgLink" id="mgAllMah">Tüm mahalleler</button></div><p id="mgMahNote"></p><div class="mgRanks" id="mgMah"></div></section></div>'+
 '<section class="card mgPeople"><div class="mgFlex"><div><h2>Personel karşılaştırması</h2><p id="mgPlace"></p></div><div class="mgFilters">'+
 '<select id="mgRole" aria-label="Unvan"><option value="">Tüm unvanlar</option>'+roles.map((r,i)=>'<option value="'+i+'">'+html(r)+'</option>').join("")+'</select>'+
 '<input id="mgSearch" type="search" aria-label="Personel ara" placeholder="Personel ara"></div></div>'+
 '<div id="mgAverage"></div><div class="mgTable" id="mgPeople"></div><p id="mgHelp"></p></section></div>';
 const refs=[];
 function link(rows,title,content,cls="mgLink"){
  if(!rows.length)return '<span>'+content+'</span>';
  const i=refs.push({rows,title})-1;
  return '<button type="button" class="'+cls+'" data-mg-ref="'+i+'" aria-label="'+html(title+" · "+rows.length+' kayıt')+'">'+content+'</button>'
 }
 function periods(){
  const d=new Date(day+"T12:00:00Z"),dow=(d.getUTCDay()+6)%7;
  const shift=n=>new Date(d.getTime()+n*86400000).toISOString().slice(0,10);
  const m=day.slice(0,7),end=new Date(d);end.setUTCMonth(d.getUTCMonth()+1,0);
  return [[day,day],[dow>=Number(day.slice(8))&&m.endsWith("-01")?first:shift(-dow),m.endsWith("-12")&&Number(day.slice(8))+6-dow>31?last:shift(6-dow)],[m+"-01",end.toISOString().slice(0,10)],[first,last]]
 }
 function summarize(items){
  let jobs=0,again=0,fees=0;
  for(const j of items)for(let i=0;i<3;i++){
   if(credited(j,i)){jobs++;if(paid(j))fees++}
   if(numbers().meta.get(j).again[i])again++
  }
  return [items.length,jobs,again,fees]
 }
 function group(items,i){
  const map=new Map();
  for(const j of items){
   const key=i===1?keyOf(j,1):JSON.stringify([keyOf(j,1),keyOf(j,2)]);
   if(!map.has(key))map.set(key,{key,title:label(j,i),area:label(j,1),rows:[]});
   map.get(key).rows.push(j)
  }
  return [...map.values()].sort((a,b)=>b.rows.length-a.rows.length||a.title.localeCompare(b.title,"tr")||a.area.localeCompare(b.area,"tr"))
 }
 function ranks(node,groups,selected,total,area){
  const prev=node.scrollTop,high=groups[0]?.rows.length||1;
  node.innerHTML=groups.map((g,i)=>{
   const n=g.rows.length,name=g.title+(area?" · "+g.area:"");
   return '<div class="mgLine"><button type="button" data-mg-choice="'+i+'" title="'+html(name)+'" aria-pressed="'+(g.key===selected)+'"><span>'+html(name)+'</span>'+
   '<span class="mgBar"><i style="width:'+(100*n/high)+'%"></i></span><span>%'+percent(n*100/total)+'</span></button>'+
   link(g.rows,name,format(n),"mgAmt")+'</div>'
  }).join("")||'<p class="mgEmpty">Bu dönem ve işlem türü için havale bulunamadı.</p>';
  node.scrollTop=prev
 }
 function draw(focus){
  refs.length=0;
  const yr=annualStats(year),meta=numbers().meta;
  const op=$("#mgOp").value,opText=op||"Tüm işlemler",source=yr.rows.filter(j=>!op||same(j[5],op));
  const range=periods(),sets=range.map(([a,b])=>source.filter(j=>{const date=meta.get(j).day;return date>=a&&date<=b})),metrics=sets.map(summarize);
  const caption=([a,b])=>dateText(a)+(a===b?"":" – "+dateText(b));
  const tag=parts[period]+" · "+caption(range[period]);
  $("#mgPeriods").innerHTML=metrics.map(([n,j,r,f],i)=>'<button type="button" aria-pressed="'+(i===period)+'" data-mg-period="'+i+'"><span class="mgLabel">'+parts[i]+'</span>'+
   '<span class="mgDate">'+caption(range[i])+'</span><span class="mgCount">'+format(n)+' <span>havale</span></span><span class="mgSub">'+format(j)+' iş · '+format(r)+' tekrar</span><span class="mgSub">'+format(f)+' yevmiyeli atama</span></button>').join("");
  $("#mgCaption").textContent="Hafta pazartesi başlar ve seçili yılla sınırlıdır. Bir havalede her kişinin işi ayrı sayılır. "+countRule(year);
  const rows=sets[period],districts=group(rows,1);
  if(!districts.some(g=>g.key===dist))dist=null;
  const activeDist=districts.find(g=>g.key===dist),districtRows=activeDist?.rows||rows;
  const neighborhoods=group(districtRows,2);
  if(!neighborhoods.some(g=>g.key===mah))mah=null;
  const activeMah=neighborhoods.find(g=>g.key===mah),selectedRows=activeMah?.rows||districtRows;
  const place=activeMah?activeMah.area+" / "+activeMah.title:activeDist?.title||"Tüm ilçeler";
  $("#mgDistNote").textContent=parts[period]+" · "+format(rows.length)+" havale. İlçe adı filtreler, sayı kayıtları açar.";
  $("#mgMahNote").textContent=(activeDist?.title||"Tüm ilçeler")+" · "+format(districtRows.length)+" havale. Mahalle adı personel tablosunu filtreler.";
  $("#mgAllDist").disabled=dist===null&&mah===null;
  $("#mgAllMah").disabled=mah===null;
  ranks($("#mgDist"),districts,dist,rows.length,false);
  ranks($("#mgMah"),neighborhoods,mah,districtRows.length,!activeDist);
  $("#mgRecords").disabled=!rows.length;
  $("#mgRecords").onclick=()=>reportDrill(tag+" · "+opText,rows);
  $("#mgDist").onclick=e=>{
   const b=e.target.closest("[data-mg-choice]");if(!b)return;
   const key=districts[+b.dataset.mgChoice].key;
   dist=key===dist?null:key;mah=null;$("#mgMah").scrollTop=0;draw("#mgDist [data-mg-choice='"+b.dataset.mgChoice+"']")
  };
  $("#mgMah").onclick=e=>{
   const b=e.target.closest("[data-mg-choice]");if(!b)return;
   const key=neighborhoods[+b.dataset.mgChoice].key;
   mah=key===mah?null:key;draw("#mgMah [data-mg-choice='"+b.dataset.mgChoice+"']")
  };
  const baseMode=period===3&&dist===null&&mah===null,people=new Map();
  function get(name,role){
   const key=personKey(role,name);
   if(!people.has(key))people.set(key,{name:str(name),role,raw:[],jobs:[],fees:[],again:[]});
   return people.get(key)
  }
  for(const s of db.staff)if(str(s.name))get(s.name,s.role).inGroup=s.active&&!s.duty;
  for(const j of selectedRows)for(let i=0;i<3;i++){
   if(!str(j[6+i])||meta.get(j).duplicateSlot[i])continue;
   const s=get(j[6+i],i);
   s.raw.push(j);
   if(meta.get(j).again[i])s.again.push(j);
   if(!credited(j,i))continue;
   s.jobs.push(j);if(paid(j))s.fees.push(j)
  }
  if(baseMode)for(const [name,role,kind] of db.loads)if(roles[role]&&str(name)&&(!op||same(op,kind))&&jobLoad({name,role},op,year).base)get(name,Number(role));
  const roster=[...people.values()];
  for(const p of roster){
   p.base=baseMode?jobLoad(p,op,year).base:0;
   p.score=p.jobs.length+p.base;
   p.weight=p.jobs.reduce((a,j)=>a+operationWeight(j[5]),0)
  }
  const mean=roles.map((r,i)=>{
   const group=roster.filter(p=>p.role===i&&p.inGroup);
   return group.length?group.reduce((n,p)=>n+p.weight,0)/group.length:null
  });
  for(const p of roster)p.delta=mean[p.role]?(p.weight/mean[p.role]-1)*100:null;
  const delta=p=>p.delta===null?"—":(p.delta>0.05?"+":p.delta<-.05?"−":"")+"%"+percent(Math.abs(p.delta));
  const columns=[["name","Personel"],["role","Unvan"],["jobs","İş"],["fees","Yevmiye"],["again",excludeRepeats(year)?"Tekrar (+0)":"Tekrar (dahil)"],...(baseMode?[["base","Başlangıç"]]:[]),["score","Toplam"],["weight","Ağırlıklı yük"],["delta","Ort. farkı"]];
  $("#mgPlace").innerHTML=html(tag+" · "+opText+" · "+place)+" · "+link(selectedRows,tag+" · "+place,format(selectedRows.length)+" havale");
  $("#mgHelp").textContent=(baseMode?"Toplam, iş ve başlangıç sayılarının toplamıdır.":"Toplam, bu seçimde iş yüküne eklenen atama sayısıdır. Başlangıç yalnız yıllık il genelinde eklenir.")+" "+countRule(year)+" Ağırlıklı yük, sayılan işlerin katsayı toplamıdır. Fark, aynı unvandaki aktif personelin ortalama ağırlıklı yüküne göredir. İş almayanlar dahildir. * işaretli pasif, sürekli görevli ve eski personel ortalama dışındadır. Personel ismi tüm atamalarını, sayılar ilgili kayıtları açar.";
  const keep=refs.length;
  function renderTable(focusCol){
   refs.length=keep;
   const role=$("#mgRole").value,search=norm($("#mgSearch").value);
   const shown=roster.filter(p=>(role===""||p.role===Number(role))&&norm(p.name).includes(search));
   if(!columns.some(c=>c[0]===sort)){sort="weight";dir=-1}
   const val=p=>Array.isArray(p[sort])?p[sort].length:p[sort];
   shown.sort((a,b)=>{
    if(val(a)===null&&val(b)!==null)return 1;
    if(val(a)!==null&&val(b)===null)return -1;
    return (sort==="name"?a.name.localeCompare(b.name,"tr"):val(a)-val(b))*dir||a.name.localeCompare(b.name,"tr")||a.role-b.role
   });
   $("#mgAverage").innerHTML='<strong>'+format(shown.length)+' kişi</strong>'+roles.map((r,i)=>mean[i]===null||role!==""&&i!==Number(role)?"":'<span>'+r+' ağırlıklı ort. <b>'+percent(mean[i])+'</b></span>').join("");
   const top=$("#mgPeople").scrollTop;
   $("#mgPeople").innerHTML='<table><thead><tr>'+columns.map(([col,name])=>'<th scope="col"'+(sort===col?' aria-sort="'+(dir>0?"ascending":"descending")+'"':'')+'><button type="button" data-mg-sort="'+col+'">'+name+(sort===col?(dir>0?" ↑":" ↓"):"")+'</button></th>').join("")+'</tr></thead><tbody>'+
   (shown.map(p=>'<tr>'+columns.map(([c,title])=>{
    const value=p[c],name=p.name+" · "+roles[p.role];
    const content=c==="name"?link(p.raw,name,html(p.name)+(p.inGroup?"":" *")):c==="role"?roles[p.role]:Array.isArray(value)?link(value,name+" · "+title,format(value.length)):c==="delta"?'<span class="mgRatio '+(p.delta>0?"mgPlus":p.delta<0?"mgMinus":"")+'">'+delta(p)+'</span>':c==="weight"?'<b>'+format(value)+'</b>':format(value);
    return '<td>'+content+'</td>'
   }).join("")+'</tr>').join("")||'<tr><td colspan="'+columns.length+'">Personel bulunamadı.</td></tr>')+'</tbody></table>';
   $("#mgPeople").scrollTop=top;
   if(focusCol)$('#mgPeople [data-mg-sort="'+focusCol+'"]')?.focus({preventScroll:true});
   $("#mgCsv").onclick=()=>{
    const out=[["Yönetici özeti",year,opText,"Rapor tarihi",dateText(day)],["Dönem","Başlangıç","Bitiş","Havale","İş",excludeRepeats(year)?"Tekrar (+0)":"Tekrar (dahil)","Yevmiyeli atama"],
     ...parts.map((v,i)=>[v,...range[i].map(dateText),...metrics[i]]),[],["İlçeler",tag],["İlçe","Havale","Pay (%)"],
     ...districts.map(g=>[g.title,g.rows.length,percent(100*g.rows.length/rows.length)]),[],["Mahalleler",activeDist?.title||"Tüm ilçeler"],["İlçe","Mahalle","Havale","Pay (%)"],
     ...neighborhoods.map(g=>[g.area,g.title,g.rows.length,percent(100*g.rows.length/districtRows.length)]),[],["Personel",tag,place,role===""?"Tüm unvanlar":roles[Number(role)],$("#mgSearch").value],
     [...columns.map(c=>c[1]),"Unvan ortalaması"],...shown.map(p=>[...columns.map(([c])=>c==="role"?roles[p.role]:c==="delta"?delta(p):c==="weight"?format(p.weight):c==="name"?p.name+(p.inGroup?"":" *"):Array.isArray(p[c])?p[c].length:p[c]),mean[p.role]===null?"—":percent(mean[p.role])]),[],[$("#mgHelp").textContent]];
    download("Yonetici_Ozeti_"+day+".csv",csv(out),"text/csv;charset=utf-8")
   }
  }
  $("#mgPeople").onclick=e=>{
   const btn=e.target.closest("[data-mg-sort]");if(!btn)return;
   const k=btn.dataset.mgSort;dir=sort===k?-dir:["name","role"].includes(k)?1:-1;sort=k;renderTable(k)
  };
  $("#mgSearch").oninput=$("#mgRole").onchange=()=>{ $("#mgPeople").scrollTop=0;renderTable() };
  renderTable();
  if(focus)$(focus)?.focus({preventScroll:true})
 }
 $("#mgr").onclick=e=>{const b=e.target.closest("[data-mg-ref]");if(b){const x=refs[+b.dataset.mgRef];reportDrill(x.title,x.rows)}};
 $("#mgPeriods").onclick=e=>{const b=e.target.closest("[data-mg-period]");if(b){period=+b.dataset.mgPeriod;draw('[data-mg-period="'+period+'"]')}};
 $("#mgAllDist").onclick=()=>{dist=null;mah=null;draw()};
 $("#mgAllMah").onclick=()=>{mah=null;draw()};
 $("#mgDay").onchange=e=>{
  if(!e.target.value||!e.target.validity.valid){e.target.value=day;toast(year+" yılı içinde bir tarih seçin.");return}
  day=e.target.value;draw()
 };
 $("#mgOp").onchange=()=>draw();
 $("#mgReset").onclick=()=>managerView();
 draw()
}
// Only the bundled seed defines the demo catalog. Validate both reads and writes.
function validateDemo(data) {
  const check = (ok, message = "Kayıtlar deneme biçimine uygun değil.") => {
    if (!ok) throw new Error(message);
  };
  const object = (value, required, optional = []) => {
    check(value !== null && typeof value === "object" && !Array.isArray(value));
    check(required.every(k => Object.hasOwn(value, k)) &&
      Object.keys(value).every(k => required.includes(k) || optional.includes(k)));
  };
  const list = (value, max, min = 0) => {
    check(Array.isArray(value) && value.length >= min && value.length <= max &&
      Object.keys(value).length === value.length);
    return value;
  };
  const tuple = (value, n) => list(value, n, n);
  const flag = value => typeof value === "boolean";
  const count = value => Number.isSafeInteger(value) && value >= 0 && value <= 999999;
  const year = x => (typeof x === "string" || Number.isInteger(x)) && /^[1-9]\d{3}$/.test(x);
  const day = value => {
    check(typeof value === "string");
    const date = value.replace(/^(\d{2})\.(\d{2})\.(\d{4})$/, "$3-$2-$1");
    check(/^[1-9]\d{3}-\d\d-\d\d$/.test(date) && Number.isFinite(Date.parse(date)) &&
      new Date(date).toISOString().slice(0, 10) === date, "Geçerli bir tarih seçin.");
    return date;
  };
  const catalog = (rows, expected, key, message,extra) => {
    const remaining = new Set(expected.map(key));
    const seen = new Set();
    check(Array.isArray(rows) && rows.length <= 500, message);
    for (const value of rows) {
      const id=key(value);
      check(!seen.has(id) && (remaining.delete(id) || extra(value)), message);
      seen.add(id);
    }
    check(!remaining.size,message);
  };
  object(data, ["version", "staff", "jobs", "operations", "districts", "places", "leave", "loads"],
    ["teams", "duties", "archive", "isTakipAyarlar"]);
  check(data.version === 1);
  if (Object.hasOwn(data, "teams")) tuple(data.teams, 0);
  if (Object.hasOwn(data, "duties")) tuple(data.duties, 0);
  if (Object.hasOwn(data, "archive")) object(data.archive, []);

  const person = (role, name) => {
    check(Number.isInteger(role) && typeof name === "string");
    return data.staff.some(p => p.role === role && p.name === name);
  };
  const place = (district, neighborhood) =>
    data.places.some(([d, n]) => d === district && n === neighborhood);
  catalog(data.staff, seed.staff, p => {
    object(p, ["name", "role", "active"], ["duty"]);
    check(typeof p.name === "string" && Number.isInteger(p.role) && flag(p.active) &&
      (!Object.hasOwn(p, "duty") || flag(p.duty)));
    return p.role + "|" + p.name;
  }, "Unvana göre Mühendis 1, Tekniker 1 veya Kontrol 1 gibi numaralı bir ad kullanın.",p =>
    p.role>=0 && p.role<=2 && /^(Mühendis|Tekniker|Kontrol) [1-9]\d?$/.test(p.name) &&
    p.name.startsWith(["Mühendis ","Tekniker ","Kontrol "][p.role]));
  catalog(data.operations, seed.operations, o => {
    object(o, ["name", "daily"], ["archived"]);
    check(typeof o.name === "string" && flag(o.daily) &&
      (!Object.hasOwn(o, "archived") || flag(o.archived)));
    return JSON.stringify([o.name, o.daily]);
  }, "İşlem 1 ile İşlem 99 arasında bir örnek kullanın.",o=>/^İşlem [1-9]\d?$/.test(o.name));
  const staffNames=new Set(data.staff.map(p=>p.name)), ops=new Set(data.operations.map(o=>o.name));
  check(ops.size===data.operations.length);
  catalog(data.districts, seed.districts, x => x, "İlçe 1 ile İlçe 99 arasında bir örnek kullanın.", x=>typeof x==="string" && /^İlçe [1-9]\d?$/.test(x));
  catalog(data.places, seed.places, p => {
    tuple(p, 2);
    check(p.every(x => typeof x === "string"));
    return JSON.stringify(p);
  }, "Mahalle 1 ile Mahalle 99 arasında bir örnek kullanın.",p=>data.districts.includes(p[0]) && /^Mahalle [1-9]\d?$/.test(p[1]));

  function job(values) {
    day(values[0]);
    check(place(values[1], values[2]), "Örnek listeden ilçe ve mahalle seçin.");
    for (const v of [values[3], values[4]]) {
      check((typeof v === "string" || Number.isInteger(v)) && /^[1-9]\d?$/.test(v),
        "Deneme için ada ve parsel alanlarına 1 ile 99 arasında sayı girin.");
    }
    check(ops.has(values[5]), "Örnek listeden işlem türü seçin.");
    for (let r = 0; r < 3; r++) {
      check(values[r + 6] === "" || person(r, values[r + 6]), "Örnek listeden personel seçin.");
    }
    check(values[9] === "" || (typeof values[9] === "string" && /^Evrak No: DENEME-[1-9]\d?$/.test(values[9])),
      "Açıklamayı boş bırakın. Evrak no için DENEME-1 ile DENEME-99 arasında bir örnek kullanın veya alanı boş bırakın.");
  }
  for (const row of list(data.jobs, 10000)) {
    list(row, 11, 10);
    const values = row.slice(0, 10);
    job(values);
    // Reconstruct past revisions without allowing free text in the audit trail.
    if (row.length === 11) {
      const history = list(row[10], 1000);
      for (let i = history.length - 1; i >= 0; i--) {
        const event = history[i];
        object(event, ["at", "fields"]);
        check(typeof event.at === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(event.at) &&
          Number.isFinite(Date.parse(event.at)) && new Date(event.at).toISOString() === event.at);
        const seen = new Set();
        for (const diff of list(event.fields, 10, 1)) {
          const [index, before, after] = tuple(diff, 3);
          check(Number.isInteger(index) && index >= 0 && index < 10 && !seen.has(index) &&
            values[index] === after && before !== after);
          seen.add(index);
          values[index] = before;
        }
        job(values);
      }
    }
  }
  for (const entry of list(data.leave, 5000)) {
    const [name, start, end, deputy, kind] = tuple(entry, 5);
    check(staffNames.has(name) && day(start) <= day(end) && name !== deputy &&
      (deputy === "" || staffNames.has(deputy)) && ["İzin", "Geçici görev"].includes(kind),
      "İzin ve görev için örnek personel ve geçerli bir tarih aralığı seçin.");
  }
  for (const entry of list(data.loads, 10000)) {
    const [name, role, op, number, y] = list(entry, 5, 4);
    check(person(role, name) && ops.has(op) && count(number) && (entry.length === 4 || year(y)),
      "Başlangıç yükünü, personeli ve işlem türünü kontrol edin.");
  }
  if (Object.hasOwn(data, "isTakipAyarlar")) {
    const settings = data.isTakipAyarlar;
    object(settings, [], ["gunluk", "isKatsayilari"]);
    const pairs = (rows, validNumber) => {
      const seen = new Set();
      for (const row of list(rows, ops.size)) {
        const [op, number] = tuple(row, 2);
        check(ops.has(op) && !seen.has(op) && validNumber(number),
          "İşlem türünü, günlük limiti ve katsayıyı kontrol edin.");
        seen.add(op);
      }
    };
    if (Object.hasOwn(settings, "gunluk")) {
      const limits = settings.gunluk;
      object(limits, ["general", "items"]);
      check(count(limits.general), "Günlük limit 0 ile 999999 arasında bir tam sayı olmalı.");
      pairs(limits.items, count);
    }
    if (Object.hasOwn(settings, "isKatsayilari")) {
      const weights = settings.isKatsayilari;
      check(weights !== null && typeof weights === "object" && !Array.isArray(weights));
      for (const [y, rows] of Object.entries(weights)) {
        check(year(y));
        pairs(rows, n => Number.isFinite(n) && n >= 0.01 && n <= 10000 && Math.round(n * 100) / 100 === n);
      }
    }
  }
  return true;
}

// Yalnızca bu denemenin ortak kayıtları. Okuma oturumdan bağımsızdır.
function demoStore({owner, repo, branch, path, validate}) {
  const fail = (code, message) => { throw Object.assign(new Error(message), {code}); };
  if (typeof owner !== "string" || !/^[a-z0-9][a-z0-9-]{0,38}$/i.test(owner) ||
      typeof repo !== "string" || !/^[a-z0-9_-][a-z0-9_.-]{0,99}$/i.test(repo) ||
      branch !== "demo-data" || path !== "data/records.json" || typeof validate !== "function") {
    fail("CONFIG", "Deneme deposu tanımı geçersiz.");
  }
  const name = owner + "/" + repo;
  const base = "https://api.github.com/repos/" + name;
  const file = base + "/contents/" + path;
  const limit = 800000;
  const isSha = s => typeof s === "string" && /^[a-f0-9]{40}$/i.test(s);
  const invalid = () => fail("INVALID", "Ortak dosya geçerli deneme verisi içermiyor.");
  const tooLarge = () => fail("LIMIT", "Deneme dosyası 800 KB sınırını aşıyor.");
  const stale = () => fail("STALE", "Ortak kayıtlar değişti. Güncel listeyi kontrol edip işlemi yeniden onaylayın.");
  const noAccess = () => fail("NO_ACCESS", "Bu işlem için deneme deposuna yazma izni olan bir GitHub anahtarı gerekiyor.");
  let key = "", generation = 0;
  function disconnect() { generation++; key = ""; }
  function checked(data) {
    try { if (validate(data) !== false) return data; } catch {}
    invalid();
  }
  async function request(url, auth = "", body) {
    const headers = {Accept: "application/vnd.github+json"};
    if (auth) headers.Authorization = "Bearer " + auth;
    if (body) headers["Content-Type"] = "application/json";
    let res;
    try {
      res = await fetch(url, {
        method: body ? "PUT" : "GET", headers, body, cache: "no-store",
        credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
        signal: AbortSignal.timeout(15000)
      });
    } catch {
      fail("NETWORK", "GitHub yanıt vermedi. Bağlantıyı ve kayıt durumunu kontrol edin.");
    }
    if (res.status === 429 || (res.status === 403 && res.headers?.get("x-ratelimit-remaining") === "0"))
      fail("RATE", "GitHub istek sınırına ulaşıldı. Bir süre sonra tekrar deneyin.");
    if (body && [409, 422].includes(res.status)) stale();
    if (auth && [401, 403, 404].includes(res.status)) {
      if (res.status === 401 && auth === key) disconnect();
      noAccess();
    }
    if (!res.ok) fail("NETWORK", "GitHub işlemi doğrulanamadı. Ortak dosyayı ve bağlantıyı kontrol edin.");
    if (url === base && auth.startsWith("ghp_") &&
        res.headers?.get("x-oauth-scopes")?.trim() !== "public_repo") {
      fail("NO_ACCESS", "Bu klasik anahtar kabul edilmedi. Yalnız public_repo yetkisi kabul edilir.");
    }
    try { return await res.json(); } catch {
      fail("NETWORK", "GitHub yanıtı okunamadı. Kayıt durumunu kontrol edin.");
    }
  }
  async function connect(token) {
    disconnect();
    const id = generation;
    const candidate = typeof token === "string" ? token.trim() : "";
    if (!/^(?:github_pat_[a-zA-Z0-9_]{30,245}|ghp_[a-zA-Z0-9]{36})$/.test(candidate)) noAccess();
    const info = await request(base, candidate);
    if (id !== generation || info?.full_name?.toLowerCase() !== name.toLowerCase() ||
        info.private !== false || (info.visibility && info.visibility !== "public") ||
        info.permissions?.push !== true || info.disabled || info.archived) noAccess();
    key = candidate;
    return true;
  }
  async function read() {
    const entry = await request(file + "?ref=" + branch + "&t=" + Date.now(), key);
    if (entry?.size > limit) tooLarge();
    if (entry?.type !== "file" || !isSha(entry.sha) || entry.encoding !== "base64" ||
        typeof entry.content !== "string" || entry.content.length > limit * 1.5) invalid();
    let data;
    try {
      const bytes = Uint8Array.from(atob(entry.content), ch => ch.charCodeAt(0));
      if (bytes.length !== entry.size || bytes.length > limit) invalid();
      data = JSON.parse(new TextDecoder("utf-8", {fatal: true}).decode(bytes));
    } catch { invalid(); }
    return {data: checked(data), sha: entry.sha};
  }
  async function write(data, sha) {
    if (!key) noAccess();
    if (!isSha(sha)) stale();
    let raw, snapshot;
    try {
      raw = JSON.stringify(data);
      snapshot = JSON.parse(raw);
    } catch { invalid(); }
    checked(snapshot);
    if (raw.includes(key)) fail("INVALID", "Erişim anahtarı kayıt alanlarına girilemez.");
    const bytes = new TextEncoder().encode(raw);
    if (bytes.length > limit) tooLarge();
    let binary = "";
    for (let i = 0; i < bytes.length; i += 16384)
      binary += String.fromCharCode(...bytes.subarray(i, i + 16384));
    const body = JSON.stringify({branch, sha, message: "Örnek kayıtları güncelle", content: btoa(binary)});
    try {
      const result = await request(file, key, body);
      if (!isSha(result?.content?.sha)) fail("NETWORK", "GitHub kayıt sürümü doğrulanamadı.");
      return {data: snapshot, sha: result.content.sha};
    } catch (err) {
      if (!["STALE", "NETWORK"].includes(err.code)) throw err;
      // Sunucu yazmış ancak yanıt kesilmiş olabilir. İkinci bir PUT göndermeyin.
      let current;
      try { current = await read(); } catch { throw err; }
      if (JSON.stringify(current.data) === raw) return current;
      if (current.sha !== sha) stale();
      throw err;
    }
  }
  return Object.freeze({read, write, connect, disconnect, connected: () => Boolean(key)});
}

// Only demo records can reach GitHub. Display preferences never leave this browser.
const shared=demoStore({owner:"bekirdosya-lgtm",repo:"is-dagitim-demo",branch:"demo-data",path:"data/records.json",validate:validateDemo});
const localFile={active:false,manual:false,closed:false,saving:false,lastSave:""};
const localError=e=>e?.message||"İşlem tamamlanamadı.";
const prefsKey="is-dagitim-demo:preferences:v1",copyKey="is-dagitim-demo:isolated:v1";
const prefFields=["siralama","istatistik","yukGorunumu"];
let baseSha="",trialOnly=false,loading=false,revision=0,lastCheck=0,notice="",needsReload=false;
function publicData(d){
 const stripped=structuredClone(d);
 if(stripped.isTakipAyarlar)for(const key of prefFields)delete stripped.isTakipAyarlar[key];
 validateDemo(stripped);
 return stripped
}
function getPrefs(d){
 const prefs={};
 for(const k of prefFields)if(d?.isTakipAyarlar?.[k])prefs[k]=d.isTakipAyarlar[k];
 return prefs
}
function adopt(d,sha){
 validateDemo(d);
 let prefs={};try{prefs=getPrefs({isTakipAyarlar:JSON.parse(localStorage.getItem(prefsKey)||"{}")})}catch{}
 const next=structuredClone(d);
 next.isTakipAyarlar={...next.isTakipAyarlar,...prefs};
 db=next;baseSha=sha;needsReload=false;notice="";revision++;
}
function statusUI(){
 const el=$("#cloudMode");
 el.textContent=localFile.saving?"Kaydediliyor…":loading&&!localFile.active?"Liste açılıyor…":trialOnly?"Deneme · Bu tarayıcı":shared.connected()?"Deneme · Yazma açık":baseSha?"Deneme · Ortak liste":"Örnekler · Bağlan";
 el.classList.toggle("caution",trialOnly||!!notice);
 el.disabled=localFile.saving||!localFile.active;
 $("#demoBanner").hidden=!notice;$("#demoMessage").textContent=notice;
 $("#checkRemote").textContent=needsReload?"Güncel listeyi al":"Tekrar bağlan";
 $("#checkRemote").disabled=localFile.saving||loading;
}
function redrawData(){
 if(page==="jobs"&&redrawReport){syncYearBar();redrawReport()}
 else if(page==="new"&&$("#jobForm")){syncYearBar();renderHistory();renderAssignmentStats();paintFormState()}
 else{const y=window.scrollY;go(page);window.scrollTo(0,y)}
}
async function syncDemo(force=false){
 if(loading||trialOnly||localFile.closed||localFile.saving)return;
 if(!force&&(document.hidden||$("#dialog").open||submittingJob||Date.now()-lastCheck<(shared.connected()?20000:125000)))return;
 const rev=revision;lastCheck=Date.now();loading=true;statusUI();
 try{
  const current=await shared.read();
  if(rev!==revision||trialOnly||localFile.closed||localFile.saving)return;
  if(current.sha===baseSha){notice="";needsReload=false;if(force)toast("Ortak liste güncel.");return}
  if($("#dialog").open||submittingJob||(!force&&(
    ["staff","leave","settings","manager"].includes(page)||
    (page==="new"&&($("#jNewMah")?.value||draft().slice(1).some(Boolean)))))){
   needsReload=true;notice="Ortak kayıtlar değişti. Kaydetmeden önce güncel listeyi alın.";return
  }
  adopt(current.data,current.sha);redrawData();toast("Ortak kayıtlar güncellendi.")
 }catch(e){
  if(rev===revision&&!trialOnly&&!localFile.saving)notice=e.message+" "+(baseSha?"Son görülen liste gösteriliyor.":"Yalnızca örnekler gösteriliyor.")
 }finally{loading=false;statusUI()}
}
async function login(){
 const result=modal('<div class="cloudHelp"><h2>Ortak kayda bağlan</h2><p>Bu denemedeki ortak kayıtlar herkese açıktır. Yalnızca örnek veri kullanın. GitHub şifrenizi girmeyin, anahtarınızı paylaşmayın.</p><p>Depo sahibiyseniz yalnızca <b>is-dagitim-demo</b> için içerik okuma ve yazma izinli sınırlı bir GitHub anahtarı kullanın.</p><details><summary>Davet edilen geliştiriciler</summary><p>GitHub dış katılımcıların bu depoya yazması için klasik anahtar gerektirir. Yalnız public_repo kapsamı kabul edilir. Bu yetki hesabınızın diğer açık depolarını da kapsar. Riski kabul etmiyorsanız tarayıcıda deneme seçeneğini kullanın.</p></details><p></p><label>Kendi erişim anahtarınız<input id="demoAccess" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="256"></label><p class="muted">Anahtar yalnızca GitHub API’sine gönderilir. Sayfa yenilendiğinde yeniden bağlanmanız gerekir.</p></div>',[cancel,["ok","Bağlan",true]]);
 const field=$("#demoAccess");const action=await result;
 let value=field.value.trim();field.value="";field.remove();
 if(action!=="ok")return false;
 if(!/^(?:github_pat_[a-zA-Z0-9_]{30,245}|ghp_[a-zA-Z0-9]{36})$/.test(value))throw Error("GitHub erişim anahtarı biçimi geçersiz.");
 if(value.startsWith("ghp_")&&await modal('<h2>Klasik anahtarın kapsamı</h2><p>public_repo yetkisi, hesabınızla yazabildiğiniz diğer açık depolara da erişebilir. Yalnızca tüm proje geliştiricilerine güveniyorsanız ilerleyin. Başkasının anahtarını kullanmayın.</p>',[cancel,["yes","Bu oturumda kullan",true]])!=="yes")return false;
 try{await shared.connect(value)}finally{value=""}
 try{
  const current=await shared.read();
  const changed=current.sha!==baseSha;
  adopt(current.data,current.sha);trialOnly=false;localStorage.removeItem(copyKey+":mode");lastCheck=Date.now();
  if(changed){redrawData();toast("Güncel liste açıldı. İşlemi kontrol edip yeniden onaylayın.");return false}
  return true
 }catch(e){shared.disconnect();throw e}
}
async function saveLocal(next,operation,restoring=false,displayOnly=false){
 if(!localFile.active||localFile.closed||localFile.saving)throw Error("Önce devam eden işlemin tamamlanmasını bekleyin.");
 if(displayOnly){localStorage.setItem(prefsKey,JSON.stringify(getPrefs(next)));return}
 const payload=publicData(next);
 revision++;localFile.saving=true;statusUI();$(".layout").inert=true;
 try{
  if(!trialOnly&&!shared.connected()){
   const action=await modal('<h2>Nereye kaydedilsin?</h2><p>Ortak kayıtlar herkese açıktır. Yalnızca örnek veri kullanın.</p><p><b>Bu tarayıcıda dene</b> seçeneği ayrı bir kopya oluşturur. Bu kopya başka bilgisayarlarda görünmez ve GitHub’a aktarılmaz.</p><p><b>Ortak listeye kaydet</b> için bu deneme deposuna yazma yetkisi gerekir.</p>',[cancel,["trial","Bu tarayıcıda dene"],["connect","Ortak listeye kaydet",true]]);
   if(action==="trial"){
    if(localStorage.getItem(copyKey)&&await modal('<h2>Önceki tarayıcı denemesi</h2><p>Bu tarayıcıda bir kopya var. Yeni bir deneme başlatırsanız önceki yerel kopya değişir. Önceki kopyayı açmak için sol menüdeki bağlantıyı kullanabilirsiniz.</p>',[cancel,["replace","Yeni deneme başlat",true]])!=="replace")throw Error("Önceki kopya korundu.");
    localStorage.setItem(copyKey,JSON.stringify(payload));localStorage.setItem(copyKey+":mode","trial");
    trialOnly=true;baseSha="";notice="";needsReload=false
   }else if(action==="connect"){
    if(!await login())throw Error("Ortak listeye yazılmadı. Formu kontrol edip yeniden onaylayın.")
   }else throw Error("İşlem iptal edildi.")
  }
  if(trialOnly){
   localStorage.setItem(copyKey,JSON.stringify(payload));
  }else{
   if(needsReload||!baseSha)throw Error("Önce güncel ortak listeyi alın.");
   const saved=await shared.write(payload,baseSha);
   baseSha=saved.sha;lastCheck=Date.now();notice="";
  }
  localFile.lastSave=new Date().toLocaleString("tr-TR")
 }catch(e){
  if(e.code==="STALE"){needsReload=true;notice=e.message}
  if(e.code==="NETWORK"||e.code==="RATE")notice=e.message;
  throw e
 }finally{revision++;localFile.saving=false;$(".layout").inert=false;statusUI()}
}
async function connectionPanel(){
 if($("#dialog").open||localFile.saving||localFile.closed||!localFile.active)return;
 const buttons=[["cancel","Kapat"]];
 if(trialOnly)buttons.push(["shared","Ortak listeyi aç",true]);
 else {
  buttons.push(["sync","Listeyi yenile"]);
  if(localStorage.getItem(copyKey))buttons.push(["local","Tarayıcı kopyasını aç"]);
  buttons.push(shared.connected()?["disconnect","Yazma oturumunu kapat"]:["connect","Ortak kayda bağlan",true])
 }
 const explain=trialOnly?"Bu tarayıcıdaki deneme ayrı tutulur. Ortak listeye geçtiğinizde yerel kopya korunur, GitHub’a gönderilmez.":(shared.connected()?"Ortak yazma oturumu açık. Kaydedilen örnek değişiklikler diğer cihazlarda da görünür.":"Ortak listeyi görüntüleyebilirsiniz. Ortak kayda yazmak için size ait yetkili GitHub erişimi gerekir.");
 const action=await modal('<h2>Deneme kayıtları</h2><p>'+explain+'</p><p class="hint warning">Gerçek veri girmeyin. Ortak liste herkese açıktır.</p><p class="muted">Örnek alanlar için Kuzey / A1, 12 ada ve 8 parseli kullanabilirsiniz. Ada ve parsel 1–99 aralığındadır. Evrak numarası örneği DENEME-1.</p>',buttons);
 if(action==="cancel")return;
 if(action==="sync"){await syncDemo(true);return}
 revision++;$(".layout").inert=true;localFile.saving=true;
 try{
  if(action==="shared"){
   const loaded=await shared.read();adopt(loaded.data,loaded.sha);trialOnly=false;localStorage.removeItem(copyKey+":mode");go("home")
  }else if(action==="local"){
   adopt(JSON.parse(localStorage.getItem(copyKey)),"");trialOnly=true;shared.disconnect();localStorage.setItem(copyKey+":mode","trial");go("home")
  }else if(action==="connect"){if(await login())toast("Ortak kayda yazma oturumu açıldı.")}
  else if(action==="disconnect"){shared.disconnect();toast("Yazma oturumu kapatıldı.")}
 }catch(e){toast(e.message)}finally{revision++;localFile.saving=false;$(".layout").inert=false;statusUI()}
}
async function openApp(){
 validateDemo(seed);
 go("home");$(".layout").inert=true;loading=true;statusUI();
 try{
  if(localStorage.getItem(copyKey+":mode")==="trial"){
   adopt(JSON.parse(localStorage.getItem(copyKey)),"");trialOnly=true
  }else{
   const loaded=await shared.read();adopt(loaded.data,loaded.sha);lastCheck=Date.now()
  }
 }catch(e){
  adopt(seed,"");notice="Ortak liste alınamadı. Örnek kayıtları görüyorsunuz. "+(e.code?e.message:"Tarayıcı ayarlarını kontrol edin.")
 }finally{
  loading=false;localFile.active=true;$(".layout").inert=false;go("home");statusUI()
 }
}
$("#cloudMode").onclick=connectionPanel;
$("#checkRemote").onclick=()=>syncDemo(true);
$("#quitApp").onclick=async()=>{
 if(localFile.saving||$("#dialog").open)return;
 if(await modal("<h2>Program kapatılsın mı?</h2><p>Bu sekmedeki yazma oturumu sonlanır. Kaydedilmiş kayıtlar korunur.</p>",[cancel,["ok","Programı kapat",true]])!=="ok")return;
 shared.disconnect();localFile.active=false;localFile.closed=true;revision++;
 $(".layout").inert=true;$("#dialogText").replaceChildren();$("#dialogActions").replaceChildren();
 $(".layout").hidden=true;$(".layout").style.display="none";
 const section=document.createElement("section");section.className="card";
 section.innerHTML='<h2>Program kapatıldı.</h2><button type="button" class="primary">Tekrar aç</button>';
 section.querySelector("button").onclick=()=>location.reload();document.body.prepend(section)
};
window.addEventListener("beforeunload",e=>{if(localFile.saving){e.preventDefault();e.returnValue=""}});
window.addEventListener("pagehide",()=>{shared.disconnect();if($("#demoAccess"))$("#demoAccess").value="";statusUI()});
setInterval(()=>syncDemo(),5000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)syncDemo()});
async function exportDemoExcel(rows){
 try{
  const parts=await readExcelZip(Uint8Array.from(atob(comparisonModel),ch=>ch.charCodeAt(0)));
  const matrix=[reportCSVHeaders,...rows.map(j=>[dateText(j[0]),...j.slice(1,10)])];
  const xml=matrix.map((r,i)=>'<row r="'+(i+1)+'">'+r.map((v,j)=>'<c r="'+excelLabel(j+1)+(i+1)+'" t="inlineStr"><is><t>'+xmlEscape(xToken(v))+'</t></is></c>').join("")+"</row>").join("");
  parts.set("xl/worksheets/sheet1.xml",enc.encode('<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols><col min="1" max="10" width="22" customWidth="1"/></cols><sheetData>'+xml+'</sheetData></worksheet>'));
  download("Deneme-Havaleler-"+today()+".xlsx",makeZip([...parts],""),"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
 }catch(e){toast("Excel raporu hazırlanamadı. "+e.message)}
}
openApp();
