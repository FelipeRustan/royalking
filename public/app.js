const ingredients=['BEANS','EGGS','CABBAGE','ONION','RICE','CHICKEN','CARROT','MILK','HONEY','CHILI'];
const labels={BEANS:'Feijão',EGGS:'Ovos',CABBAGE:'Repolho',ONION:'Cebola',RICE:'Arroz',CHICKEN:'Frango',CARROT:'Cenoura',MILK:'Leite',HONEY:'Mel',CHILI:'Pimenta'};
const eliminatory=new Set(['MILK','HONEY','CHILI']);
const gasWeights={BEANS:1.30,EGGS:.90,CABBAGE:1.10,ONION:1.60,RICE:.70,CHICKEN:.80,CARROT:.60,MILK:1.80,HONEY:1.40,CHILI:2.20};
const container=document.querySelector('#ingredients');
const values=[20,15,15,15,10,10,10,0,0,5];
const controls=[];
let currentUser=null;
let gas=0;
let eating=false;
let pressStarted=0;
let morse=[];
let fartBurstTimer;
let authMode='register';
let profileStats={attempts:0,exact:0,best:0};
let roundId=null, myExact=false, myWon=false;
let durations=[];
let timerInterval;

const secretMorse=['.','..-','-','.','.-','--','---'];

ingredients.forEach((name,index)=>{
 const row=document.createElement('div');row.className='ingredient';
 row.innerHTML=`<label for="${name}">${labels[name]}</label><input id="${name}" type="range" min="0" max="100" value="${values[index]}"><output>${values[index]}%</output>`;
 container.append(row);const input=row.querySelector('input'),output=row.querySelector('output');
 input.addEventListener('input',()=>{values[index]=Number(input.value);output.textContent=`${input.value}%`;if(eliminatory.has(name)&&values[index]>5){row.classList.add('danger')}else{row.classList.remove('danger')}updateTotal();});
 controls.push(input);
});

function updateTotal(){
 const total=values.reduce((sum,value)=>sum+value,0);
 document.querySelector('#total').textContent=`${total}%`;
 document.querySelector('#total').style.color=total===100?'#70dfd1':'#ffb38a';
}

function updateGas(){
 const weighted=values.reduce((sum,value,index)=>sum+value*gasWeights[ingredients[index]],0);
 gas=Math.min(200,Math.max(0,Math.round(weighted)));
 document.querySelector('#gasPercent').textContent=`${gas}%`;
 document.querySelector('#gasFill').style.width=`${Math.min(100,gas/2)}%`;
 document.querySelector('#morseButton').disabled=!eating||!myExact||myWon;
 document.querySelector('#morseButton').classList.toggle('ready',eating&&myExact&&!myWon);
 document.querySelector('#gasFormula').textContent=`Potência = soma(percentual × peso). Pesos: ${ingredients.map(name=>`${labels[name]} ${gasWeights[name].toFixed(2)}×`).join(' · ')}.`;
}

async function addPulse(symbol,duration){
 morse.push(symbol);
 durations.push(duration);
 document.querySelector('#morseSequence').textContent=morse.join(' ');
 document.querySelector('#clearMorse').disabled=morse.length===0;
 if(morse.length===secretMorse.join('').length){
   try {
    const response=await fetch('/api/morse',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({roundId,durations})});
    const result=await response.json();if(!response.ok)throw Error(result.error);
    myWon=result.won;updateGas();document.querySelector('#status').textContent=result.message;
    if(myWon){document.querySelector('#kingTitle').textContent='REI SAPÃO SALVO';
    document.querySelector('#kingMessage').textContent='Receita e mensagem corretas! Sua medalha de ouro foi registrada.';}
    await loadRound();
   } catch(error){document.querySelector('#status').textContent=error.message}
 }
 const zone=document.querySelector('#fartZone');
 zone.classList.remove('emit');
 void zone.offsetWidth;
 zone.classList.add('emit');
 clearTimeout(fartBurstTimer);
 fartBurstTimer=setTimeout(()=>zone.classList.remove('emit'),1500);
}

document.querySelector('#eat').addEventListener('click',()=>{
 eating=myExact&&!myWon;
 if(eating){document.querySelector('#kingTitle').textContent='GÁS PRONTO';document.querySelector('#kingMessage').textContent='Use sinais curtos e longos para comunicar a mensagem Morse.'}
 else document.querySelector('#status').textContent=myWon?'Você já venceu esta rodada.':'Acerte o palpite desta rodada antes de fazer o Morse.';
 updateGas();
});

function beginPulse(event){
 event.preventDefault();
 if(!eating||!myExact||myWon||pressStarted||morse.length>=13)return;
 pressStarted=performance.now();
 document.querySelector('#morseButton').classList.add('ready');
}

function endPulse(event){
 event.preventDefault();
 if(!pressStarted)return;
 const duration=performance.now()-pressStarted;
 pressStarted=0;
 addPulse(duration>=220?'—':'•',duration);
}

const morseButton=document.querySelector('#morseButton');
morseButton.addEventListener('pointerdown',beginPulse);
morseButton.addEventListener('pointerup',endPulse);
morseButton.addEventListener('pointercancel',()=>{pressStarted=0});
morseButton.addEventListener('keydown',event=>{if(event.code==='Space'||event.code==='Enter')beginPulse(event)});
morseButton.addEventListener('keyup',event=>{if(event.code==='Space'||event.code==='Enter')endPulse(event)});
document.querySelector('#clearMorse').addEventListener('click',()=>{morse=[];durations=[];document.querySelector('#morseSequence').textContent='';document.querySelector('#clearMorse').disabled=true});

async function loadRound(){
 try{
 const response=await fetch('/api/round.php');
 if(!response.ok)throw Error('Servidor de rodada indisponível.');
 const round=await response.json();
 if(roundId&&roundId!==round.id){eating=false;morse=[];durations=[];document.querySelector('#morseSequence').textContent='';}
 roundId=round.id;myExact=round.myExact;myWon=round.myWon;updateGas();
 document.querySelector('#roundNumber').textContent=`Rodada ${round.number}`;
 document.querySelector('#attemptCount').textContent=String(round.attempts||0);
 document.querySelector('#exactCount').textContent=String(round.exactCount||0);
 document.querySelector('#bestAccuracy').textContent=round.bestAccuracy ? `${round.bestAccuracy.toFixed(1)}%` : '—';
 profileStats={attempts:round.attempts||0,exact:round.exactCount||0,best:round.bestAccuracy||0};
 if(currentUser)updateProfile();
 renderRanking(round.guesses);
 const expires=typeof round.expiresAt==='string' ? Date.parse(round.expiresAt.replace(' UTC','Z')) : round.expiresAt;
 const tick=()=>{const left=Math.max(0,expires-Date.now());const h=Math.floor(left/3600000),m=Math.floor(left%3600000/60000),s=Math.floor(left%60000/1000);document.querySelector('#timer').textContent=[h,m,s].map(x=>String(x).padStart(2,'0')).join(':')};
 tick();clearInterval(timerInterval);timerInterval=setInterval(tick,1000);
 }catch(error){document.querySelector('#status').textContent=error.message}
}

function renderRanking(entries){
 const list=document.querySelector('#ranking');list.innerHTML='';
 if(!entries.length){list.innerHTML='<li>Ainda não há vencedores nesta rodada.</li>';return}
 entries.slice(0,10).forEach(entry=>{
  const item=document.createElement('li');const medal=entry.medal==='ouro'?'🥇 Ouro':entry.medal==='prata'?'🥈 Prata':'🥉 Bronze';const detail=entry.morseAccuracy===null?`palpite ${entry.accuracy}%`:`palpite ${entry.accuracy}% · Morse ${entry.morseAccuracy}%`;item.textContent=`${medal} · @${entry.name} · ${detail}`;const rank=document.createElement('em');rank.textContent=`#${entry.rank}`;item.append(rank);list.append(item);
 });
}

document.querySelector('#submit').addEventListener('click',async()=>{
 const button=document.querySelector('#submit'),status=document.querySelector('#status');
 button.disabled=true;status.textContent='Enviando…';
 try{
  if(!currentUser)throw Error('Entre ou cadastre-se antes de enviar o palpite.');
  const response=await fetch('/api/guess.php',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:currentUser,values})});
  const result=await response.json();if(!response.ok)throw Error(result.error);
  status.textContent=`${result.message} Pontuação: ${result.accuracy.toFixed(1)}%.`;
  const card=document.querySelector('#kingCard');
  if(result.explosion){card.classList.remove('exploding');void card.offsetWidth;card.classList.add('exploding');document.querySelector('#kingTitle').textContent='BANQUETE EM CHAMAS';document.querySelector('#kingMessage').textContent='Comida demais ou leite na receita fez o banquete explodir. O rei Sapão está vivo apenas nesta história.'}
  else if(result.accuracy===100){document.querySelector('#kingTitle').textContent='MEDALHA DE PRATA';document.querySelector('#kingMessage').textContent='Acerto exato! Clique em Comer prato e complete o código Morse para ganhar ouro.'}
  else{document.querySelector('#kingTitle').textContent='O rei reagiu';document.querySelector('#kingMessage').textContent='Ajuste os ingredientes e tente uma nova estratégia na próxima rodada.'}
  await loadRound();
 }catch(error){status.textContent=error.message}finally{button.disabled=false}
});

async function auth(action){
 const name=document.querySelector('#authName').value.trim();
 const password=document.querySelector('#authPassword').value;
 const confirmPassword=document.querySelector('#confirmPassword').value;
 if(action==='register' && password!==confirmPassword)throw Error('As senhas não coincidem. Confira e tente novamente.');
 const payload=action==='register'?{name,password,confirmPassword}:{name,password};
 const response=await fetch('/api/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
 const result=await response.json();
 if(!response.ok)throw Error(result.error);
 currentUser=result.name;
 updateAccount();
 await loadRound();
}

function updateAccount(){
 document.querySelector('#accountUser').hidden=!currentUser;
 document.querySelector('#menuDeleteAccount').hidden=!currentUser;
 document.querySelector('#accountName').textContent=currentUser?`@${currentUser}`:'';
 document.querySelector('#submit').disabled=!currentUser;
 document.querySelector('#authScreen').classList.toggle('hidden',Boolean(currentUser));
 if(currentUser)updateProfile();
}

function updateProfile(){
 document.querySelector('#profileName').textContent=`@${currentUser}`;
 document.querySelector('#profileAvatar').textContent=currentUser.charAt(0).toUpperCase();
 document.querySelector('#profileAttempts').textContent=String(profileStats.attempts);
 document.querySelector('#profileExact').textContent=String(profileStats.exact);
 document.querySelector('#profileBest').textContent=profileStats.best?`${profileStats.best.toFixed(1)}%`:'—';
}

document.querySelector('#profileButton').addEventListener('click',()=>document.querySelector('#profileScreen').classList.remove('hidden'));
document.querySelector('#closeProfile').addEventListener('click',()=>document.querySelector('#profileScreen').classList.add('hidden'));
document.querySelector('#profileLogout').addEventListener('click',()=>document.querySelector('#logoutButton').click());
const menuToggle=document.querySelector('#menuToggle'),siteMenu=document.querySelector('#siteMenu');
function closeMenu(){siteMenu.hidden=true;menuToggle.setAttribute('aria-expanded','false');menuToggle.setAttribute('aria-label','Abrir menu')}
menuToggle.addEventListener('click',()=>{const open=siteMenu.hidden;siteMenu.hidden=!open;menuToggle.setAttribute('aria-expanded',String(open));menuToggle.setAttribute('aria-label',open?'Fechar menu':'Abrir menu')});
siteMenu.addEventListener('click',event=>{if(event.target.closest('a,button'))closeMenu()});
document.querySelector('#menuDeleteAccount').addEventListener('click',()=>document.querySelector('#deleteAccountButton').click());
document.addEventListener('click',event=>{if(!event.target.closest('.site-nav'))closeMenu()});
document.addEventListener('keydown',event=>{if(event.key==='Escape'){closeMenu();document.querySelector('#profileScreen').classList.add('hidden')}});

document.querySelector('#authToggle').addEventListener('click',()=>{
 authMode=authMode==='register'?'login':'register';
 document.querySelector('#authTitle').textContent=authMode==='register'?'Crie sua conta':'Entre na sua conta';
 document.querySelector('#authDescription').textContent=authMode==='register'?'Cadastre-se para participar do banquete e entrar no ranking.':'Use seu nome e senha para entrar no banquete.';
 document.querySelector('#authSubmit').textContent=authMode==='register'?'Criar conta':'Entrar';
 document.querySelector('#authToggle').textContent=authMode==='register'?'Já tenho conta · entrar':'Ainda não tenho conta · cadastrar';
 document.querySelector('#authPassword').autocomplete=authMode==='register'?'new-password':'current-password';
 const confirm=document.querySelector('#confirmPassword');
 document.querySelector('#confirmPasswordLabel').hidden=authMode!=='register';
 confirm.required=authMode==='register';confirm.value='';
 document.querySelector('#authError').textContent='';
});

document.querySelector('#authForm').addEventListener('submit',event=>{
 event.preventDefault();
 const button=document.querySelector('#authSubmit');button.disabled=true;
 document.querySelector('#authError').textContent='';
 auth(authMode).catch(error=>{document.querySelector('#authError').textContent=error.message}).finally(()=>{button.disabled=false});
});

document.querySelector('#logoutButton').addEventListener('click',async()=>{await fetch('/api/logout',{method:'POST'});currentUser=null;document.querySelector('#profileScreen').classList.add('hidden');updateAccount();document.querySelector('#authPassword').value=''});
document.querySelector('#deleteAccountButton').addEventListener('click',async()=>{
 if(!confirm('Excluir permanentemente sua conta e suas sessões? Palpites registrados podem permanecer associados ao nome no histórico do jogo. Essa ação não pode ser desfeita.'))return;
 const response=await fetch('/api/account',{method:'DELETE'});
 const result=await response.json();
 if(!response.ok){document.querySelector('#status').textContent=result.error;return}
 currentUser=null;updateAccount();document.querySelector('#authPassword').value='';
 document.querySelector('#profileScreen').classList.add('hidden');
 document.querySelector('#authError').textContent='Conta excluída.';
});

async function loadSession(){
 const response=await fetch('/api/session');
 const session=await response.json();
 currentUser=session.authenticated?session.name:null;
 updateAccount();
 await loadRound();
}

updateTotal();updateGas();loadSession();updateAccount();
