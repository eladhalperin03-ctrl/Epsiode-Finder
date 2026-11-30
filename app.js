/* Spotify Podcast Finder — PKCE OAuth prototype.
   This app deliberately does not infer completion from the current playback position.
*/
const $ = id => document.getElementById(id);
const REDIRECT_URI = `${location.origin}${location.pathname}`;
const SCOPES = ["user-read-private","user-library-read","user-read-playback-position"];
const API = "https://api.spotify.com/v1";
let accessToken = null;
let tokenExpiresAt = 0;

$("redirectUri").textContent = REDIRECT_URI;
$("clientId").value = localStorage.getItem("spotify_client_id") || "";

function base64url(bytes){return btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");}
function randomString(length=64){const chars="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~";const a=new Uint8Array(length);crypto.getRandomValues(a);return [...a].map(x=>chars[x%chars.length]).join("");}
async function sha256(s){return await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s));}
function setStatus(msg){$("status").textContent=msg;}
function showError(msg){$("authError").textContent=msg;}
function saveSession(){sessionStorage.setItem("spotify_token",accessToken);sessionStorage.setItem("spotify_expiry",String(tokenExpiresAt));}
function loadSession(){accessToken=sessionStorage.getItem("spotify_token");tokenExpiresAt=Number(sessionStorage.getItem("spotify_expiry")||0);if(accessToken&&Date.now()<tokenExpiresAt){showFinder();return true;}return false;}

async function connect(){
  showError("");
  const clientId=$("fa5593bd2ebb483b8cdbc531837467b8").value.trim();
  if(!clientId){showError("Enter your Spotify Client ID first.");return;}
  if(!window.isSecureContext){showError("Spotify sign-in requires HTTPS or localhost. Deploy this PWA to an HTTPS host first.");return;}
  const verifier=randomString(64), challenge=base64url(new Uint8Array(await sha256(verifier)));
  sessionStorage.setItem("spotify_client_id",clientId);
  const params=new URLSearchParams({client_id:clientId,response_type:"code",redirect_uri:REDIRECT_URI,scope:SCOPES.join(" "),code_challenge_method:"S256",code_challenge:challenge});
  location.href=`https://accounts.spotify.com/authorize?${params}`;
}
async function exchangeCode(){
  const params=new URLSearchParams(location.search),code=params.get("code"),err=params.get("error");
  if(err){showError(`Spotify authorization failed: ${err}`);history.replaceState({}, "", location.pathname);return;}
  if(!code)return;
  const clientId=sessionStorage.getItem("spotify_client_id"),verifier=sessionStorage.getItem("pkce_verifier");
  try{
    const response=await fetch("https://accounts.spotify.com/api/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:clientId,grant_type:"authorization_code",code,redirect_uri:REDIRECT_URI,code_verifier:verifier})});
    const data=await response.json();if(!response.ok)throw new Error(data.error_description||data.error||"Token exchange failed");
    accessToken=data.access_token;tokenExpiresAt=Date.now()+data.expires_in*1000;saveSession();
    history.replaceState({}, "", location.pathname);showFinder();
  }catch(e){showError(`Could not sign in: ${e.message}`);}
}
async function api(path){
  if(!accessToken || Date.now() >= tokenExpiresAt) {
    throw new Error("Your Spotify session expired. Please reconnect.");
  }

  const url = `${API}${path}`;

  let response;

  try {
    response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${accessToken}`
      }
    });
  } catch (e) {
    throw new Error(
      `NETWORK ERROR while requesting: ${path}\n` +
      `Full URL: ${url}\n` +
      `Browser error: ${e.message}\n` +
      `Possible causes: CORS, network blocking, or an unavailable endpoint.`
    );
  }

  const responseText = await response.text();

  let data = {};
  try {
    data = JSON.parse(responseText);
  } catch (e) {
    data = { rawResponse: responseText.slice(0, 500) };
  }

  if (!response.ok) {
    throw new Error(
      `HTTP ${response.status} while requesting: ${path}\n` +
      `Spotify response: ${JSON.stringify(data)}`
    );
  }

  return data;
}
async function showFinder(){
  $("connectPanel").classList.add("hidden");$("finderPanel").classList.remove("hidden");
  try{
    const me=await api("/me");$("accountLabel").textContent=`Connected as ${me.display_name||me.id}`;
    await loadSavedShows();
  }catch(e){setStatus(e.message);}
}
async function loadSavedShows(){
  const select=$("showSelect");select.innerHTML='<option value="">Loading saved podcasts…</option>';
  let items=[],url="/me/shows?limit=50";
  try{
    while(url){const page=await api(url);items.push(...(page.items||[]));url=page.next?new URL(page.next).pathname+new URL(page.next).search:null;}
    select.innerHTML="";
    if(!items.length){select.innerHTML='<option value="">No saved podcasts found</option>';return;}
    items.sort((a,b)=>(a.show?.name||"").localeCompare(b.show?.name||""));
    for(const item of items){const s=item.show;if(!s)continue;const opt=document.createElement("option");opt.value=s.id;opt.textContent=s.name;opt.dataset.name=s.name;select.append(opt);}
    setStatus(`${select.options.length} saved podcasts loaded.`);
  }catch(e){select.innerHTML='<option value="">Could not load podcasts</option>';setStatus(`Could not load saved podcasts: ${e.message}`);}
}
function startsWithExcluded(title,prefixes){const t=title.trim().toLocaleLowerCase();return prefixes.some(p=>p&&t.startsWith(p.toLocaleLowerCase()));}
function spotifyEpisodeUrl(id){return `https://open.spotify.com/episode/${encodeURIComponent(id)}`;}

async function findNext(){
  const showId=$("showSelect").value,showName=$("showSelect").selectedOptions[0]?.textContent||"";
  if(!showId){setStatus("Choose a podcast first.");return;}
  $("findBtn").disabled=true;$("result").classList.add("hidden");setStatus("Checking Spotify episode data…");
  try{
    // With user-read-playback-position, Spotify's show-episodes response can include
    // resume_point.fully_played for each episode. Treat missing progress data as unknown.
    const show=await api(`/shows/${encodeURIComponent(showId)}`);
    const episodes=[];let path=`/shows/${encodeURIComponent(showId)}/episodes?limit=50&market=IL`;
    while(path){const page=await api(path);episodes.push(...(page.items||[]));path=page.next?new URL(page.next).pathname+new URL(page.next).search:null;}
    const prefixes=$("prefixes").value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
    const order=$("sortOrder").value;
    episodes.sort((a,b)=>new Date(a.release_date||0)-new Date(b.release_date||0));
    if(order==="desc")episodes.reverse();
    const titleEligible=episodes.filter(e=>!startsWithExcluded(e.name||"",prefixes));
    const unknownProgress=titleEligible.filter(e=>!e.resume_point || typeof e.resume_point.fully_played!=="boolean");
    if(unknownProgress.length){
      setStatus(`Spotify returned ${episodes.length} episodes, but completion status is missing for ${unknownProgress.length} episode(s). I won't guess which are completed. Check that the user-read-playback-position permission was granted, then reconnect.`);
      return;
    }
    const eligible=$("completedRule").value==="skip"
      ? titleEligible.filter(e=>e.resume_point.fully_played!==true)
      : titleEligible;
    if(!eligible.length){setStatus("No episodes remain after applying your completion and title filters.");return;}
    const first=eligible[0];
    $("result").innerHTML="";
    const h=document.createElement("h3");h.textContent=first.name||"Untitled episode";
    const p1=document.createElement("p");p1.textContent=show.name||showName;
    const p2=document.createElement("p");p2.textContent=`Release date: ${first.release_date||"Unknown"}`;
    const p3=document.createElement("p");p3.textContent=`Progress: ${first.resume_point.fully_played ? "Completed" : first.resume_point.resume_position_ms>0 ? "Started, not completed" : "Not started"}`;
    const p4=document.createElement("p");p4.textContent=`Checked ${episodes.length} episodes; skipped ${episodes.length-titleEligible.length} title exclusions and ${titleEligible.length-eligible.length} completed episodes.`;
    const a=document.createElement("a");a.href=spotifyEpisodeUrl(first.id);a.target="_blank";a.rel="noopener";a.textContent="Open episode in Spotify";
    $("result").append(h,p1,p2,p3,p4,a);$("result").classList.remove("hidden");
    setStatus(`Found the first eligible episode after checking ${episodes.length} episodes.`);
  }catch(e){setStatus(`Could not find an episode: ${e.message}`);}
  finally{$("findBtn").disabled=false;}
}
function disconnect(){accessToken=null;tokenExpiresAt=0;sessionStorage.removeItem("spotify_token");sessionStorage.removeItem("spotify_expiry");$("finderPanel").classList.add("hidden");$("connectPanel").classList.remove("hidden");$("result").classList.add("hidden");setStatus("");}
$("connectBtn").addEventListener("click",connect);
$("findBtn").addEventListener("click",findNext);
$("disconnectBtn").addEventListener("click",disconnect);
if(loadSession()){}else exchangeCode();

if("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("./service-worker.js").catch(()=>{});
