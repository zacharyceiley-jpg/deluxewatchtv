/* Deluxe Watch Admin. Uses only the Supabase publishable key in the browser. */
(() => {
  const SUPABASE_URL = "https://eixwaavbpuqllhenoagz.supabase.co";
  const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_r64wVSg9d9I5E3FDsAXJAg_EShoMSOJ";
  const BUCKET = "deluxe-watch-media";
  const db = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
  const $ = id => document.getElementById(id);
  let currentUser = null, movies = [], shows = [], seasons = [], libraryMode = "movies";

  function message(text, error = false) {
    const el = $("status"); el.textContent = text; el.classList.remove("hidden","error");
    if (error) el.classList.add("error");
    window.scrollTo({top:0,behavior:"smooth"});
  }
  function errorText(error) { return error?.message || String(error); }
  function safeName(value) {
    return value.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,70) || "untitled";
  }
  function ext(file) { return (file.name.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g,""); }
  const MAX_VIDEO_BYTES = 800 * 1024 * 1024;
  const TUS_ENDPOINT = "https://eixwaavbpuqllhenoagz.storage.supabase.co/storage/v1/upload/resumable";

  async function upload(file, path) {
    if (!file) return null;
    const isVideo = file.type.startsWith("video/");
    if (isVideo && file.size > MAX_VIDEO_BYTES) {
      throw new Error("Video is too large. Deluxe Watch allows a maximum of 800 MB per movie or episode.");
    }

    // Use normal uploads for small files. Large videos use TUS so interrupted
    // transfers can resume and progress can be displayed.
    if (!isVideo || file.size <= 6 * 1024 * 1024) {
      const {error} = await db.storage.from(BUCKET).upload(path,file,{upsert:true,contentType:file.type || undefined});
      if (error) throw error;
      return path;
    }

    if (!window.tus?.Upload) throw new Error("The resumable upload library did not load. Refresh the page and try again.");
    const {data:{session},error:sessionError} = await db.auth.getSession();
    if (sessionError) throw sessionError;
    if (!session) throw new Error("Your admin session expired. Sign in again.");

    await new Promise((resolve,reject) => {
      const tusUpload = new window.tus.Upload(file, {
        endpoint: TUS_ENDPOINT,
        chunkSize: 6 * 1024 * 1024,
        retryDelays: [0, 1000, 3000, 5000, 10000],
        headers: {
          authorization: "Bearer " + session.access_token,
          apikey: SUPABASE_PUBLISHABLE_KEY,
          "x-upsert": "true"
        },
        metadata: {
          bucketName: BUCKET,
          objectName: path,
          contentType: file.type || "application/octet-stream",
          cacheControl: "3600"
        },
        onError: reject,
        onProgress: (sent,total) => {
          const percent = Math.round((sent / total) * 100);
          const status = $("status");
          status.textContent = "Uploading " + file.name + " — " + percent + "%";
          status.classList.remove("hidden","error");
        },
        onSuccess: resolve
      });
      tusUpload.start();
    });
    return path;
  }
  function publicURL(path) {
    if (!path) return "";
    if (/^https?:\/\//i.test(path)) return path;
    return db.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  }
  async function requireAdmin(user) {
    const {data,error} = await db.from("dw_admins").select("user_id").eq("user_id",user.id).maybeSingle();
    if (error) throw error;
    if (!data) throw new Error("This account is signed in but is not on the Deluxe Watch admin list.");
  }
  function showApp() {
    $("login-screen").classList.add("hidden"); $("app").classList.remove("hidden");
    $("signed-in-user").textContent = currentUser?.email || "";
    loadLibrary();
  }
  function showLogin() {
    $("app").classList.add("hidden"); $("login-screen").classList.remove("hidden");
  }
  async function checkSession() {
    const {data:{session}} = await db.auth.getSession();
    if (!session) return;
    try { currentUser = session.user; await requireAdmin(currentUser); showApp(); }
    catch(e) { await db.auth.signOut(); $("login-message").textContent = errorText(e); }
  }
  $("login-form").addEventListener("submit",async e=>{
    e.preventDefault(); $("login-message").textContent = "Signing in…";
    const {data,error} = await db.auth.signInWithPassword({email:$("email").value.trim(),password:$("password").value});
    if(error){$("login-message").textContent=error.message;return;}
    try { currentUser=data.user; await requireAdmin(currentUser); $("login-message").textContent=""; showApp(); }
    catch(err){await db.auth.signOut();currentUser=null;$("login-message").textContent=errorText(err);}
  });
  $("logout").addEventListener("click",async()=>{await db.auth.signOut();currentUser=null;showLogin();});
  db.auth.onAuthStateChange((_event,session)=>{if(!session){currentUser=null;showLogin();}});
  document.querySelectorAll(".nav").forEach(btn=>btn.addEventListener("click",()=>switchView(btn.dataset.view)));
  function switchView(name){
    document.querySelectorAll(".view").forEach(v=>v.classList.add("hidden"));
    $("view-"+name).classList.remove("hidden");
    document.querySelectorAll(".nav").forEach(n=>n.classList.toggle("active",n.dataset.view===name));
    if(name==="episodes") loadShowsAndSeasons();
  }
  document.querySelectorAll("[data-library]").forEach(btn=>btn.addEventListener("click",()=>{
    libraryMode=btn.dataset.library;
    document.querySelectorAll("[data-library]").forEach(b=>b.classList.toggle("active",b===btn));
    renderLibrary();
  }));
  $("refresh").addEventListener("click",loadLibrary);

  async function loadLibrary(){
    $("library-list").innerHTML='<div class="empty">Loading catalogue…</div>';
    try{
      const [m,s]=await Promise.all([
        db.from("dw_movies").select("*").order("created_at",{ascending:false}),
        db.from("dw_shows").select("*").order("created_at",{ascending:false})
      ]);
      if(m.error)throw m.error;if(s.error)throw s.error;
      movies=m.data||[];shows=s.data||[];renderLibrary();await loadShowsAndSeasons();
    }catch(e){$("library-list").innerHTML='<div class="empty"></div>';message(errorText(e),true);}
  }
  function renderLibrary(){
    const items=libraryMode==="movies"?movies:shows;
    const host=$("library-list");
    if(!items.length){host.innerHTML='<div class="empty">Nothing here yet. Add your first '+(libraryMode==="movies"?"movie":"TV show")+'.</div>';return;}
    host.innerHTML=items.map(item=>{
      const poster=publicURL(item.poster_path);
      const title=escapeHTML(item.name||"Untitled");
      const id=escapeHTML(item.id);
      return '<article class="media-card">'+(poster?'<img src="'+escapeAttr(poster)+'" alt="">':'<div class="poster-empty">No poster</div>')+
        '<div class="card-body"><h3>'+title+'</h3><small class="muted">'+(item.release_year||"Year not set")+'</small>'+
        '<div class="card-actions"><button class="quiet" data-edit="'+id+'">Edit</button><button class="quiet" data-delete="'+id+'">Delete</button></div></div></article>';
    }).join("");
    host.querySelectorAll("[data-edit]").forEach(b=>b.addEventListener("click",()=>editItem(b.dataset.edit)));
    host.querySelectorAll("[data-delete]").forEach(b=>b.addEventListener("click",()=>deleteItem(b.dataset.delete)));
  }
  function escapeHTML(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
  function escapeAttr(s){return escapeHTML(s);}
  function editItem(id){
    if(libraryMode==="movies"){
      const x=movies.find(v=>v.id===id);if(!x)return;
      $("movie-id").value=x.id;$("movie-name").value=x.name||"";$("movie-description").value=x.description||"";$("movie-year").value=x.release_year||"";
      $("movie-heading").textContent="Edit movie";switchView("movies");
    }else{
      const x=shows.find(v=>v.id===id);if(!x)return;
      $("show-id").value=x.id;$("show-name").value=x.name||"";$("show-description").value=x.description||"";$("show-year").value=x.release_year||"";
      $("show-save").textContent="Save changes";$("show-cancel").classList.remove("hidden");
      switchView("shows");
    }
  }
  async function deleteItem(id){
    const table=libraryMode==="movies"?"dw_movies":"dw_shows";
    if(!confirm("Delete this "+(libraryMode==="movies"?"movie":"TV show")+" record? This does not automatically delete its Storage files."))return;
    try{const {error}=await db.from(table).delete().eq("id",id);if(error)throw error;message("Record deleted.");await loadLibrary();}
    catch(e){message(errorText(e),true);}
  }
  $("movie-cancel").addEventListener("click",()=>{
    $("movie-form").reset();$("movie-id").value="";$("movie-heading").textContent="Add a movie";
  });
  $("movie-form").addEventListener("submit",async e=>{
    e.preventDefault();const btn=e.submitter;btn.disabled=true;
    try{
      const name=$("movie-name").value.trim(), slug=safeName(name), id=$("movie-id").value;
      const old=movies.find(x=>x.id===id);
      const posterFile=$("movie-poster").files[0],videoFile=$("movie-video").files[0];
      let poster_path=old?.poster_path||null,video_path=old?.video_path||null;
      if(posterFile)poster_path=await upload(posterFile,"movies/"+slug+"/poster."+ext(posterFile));
      if(videoFile)video_path=await upload(videoFile,"movies/"+slug+"/movie."+ext(videoFile));
      const record={name,description:$("movie-description").value.trim()||null,release_year:$("movie-year").value?Number($("movie-year").value):null,poster_path,video_path};
      const result=id?await db.from("dw_movies").update(record).eq("id",id):await db.from("dw_movies").insert(record);
      if(result.error)throw result.error;
      $("movie-form").reset();$("movie-id").value="";$("movie-heading").textContent="Add a movie";
      message("Movie saved.");await loadLibrary();switchView("library");
    }catch(err){message(errorText(err),true);}finally{btn.disabled=false;}
  });
  $("show-cancel").addEventListener("click",()=>{
    $("show-form").reset();$("show-id").value="";$("show-save").textContent="Create TV show";
  });
  $("show-form").addEventListener("submit",async e=>{
    e.preventDefault();const btn=e.submitter;btn.disabled=true;
    try{
      const id=$("show-id").value,name=$("show-name").value.trim(),slug=safeName(name),file=$("show-poster").files[0];
      const old=shows.find(x=>x.id===id);
      const poster_path=file?await upload(file,"tv/"+slug+"/poster."+ext(file)):(old?.poster_path||null);
      const record={name,description:$("show-description").value.trim()||null,release_year:$("show-year").value?Number($("show-year").value):null,poster_path};
      const result=id?await db.from("dw_shows").update(record).eq("id",id):await db.from("dw_shows").insert(record);
      if(result.error)throw result.error;
      $("show-form").reset();$("show-id").value="";$("show-save").textContent="Create TV show";
      message(id?"TV show updated.":"TV show created.");await loadLibrary();switchView("library");
    }catch(err){message(errorText(err),true);}finally{btn.disabled=false;}
  });
  async function loadShowsAndSeasons(){
    try{
      const [sr,rr]=await Promise.all([db.from("dw_shows").select("id,name").order("name"),db.from("dw_seasons").select("id,show_id,season_number,name").order("season_number")]);
      if(sr.error)throw sr.error;if(rr.error)throw rr.error;seasons=rr.data||[];
      $("season-show").innerHTML=(sr.data||[]).map(s=>'<option value="'+escapeAttr(s.id)+'">'+escapeHTML(s.name)+'</option>').join("");
      updateSeasonOptions();
      $("season-show").onchange=updateSeasonOptions;
    }catch(e){message(errorText(e),true);}
  }
  function updateSeasonOptions(){
    const showId=$("season-show").value;
    $("episode-season").innerHTML=seasons.filter(s=>s.show_id===showId).map(s=>'<option value="'+escapeAttr(s.id)+'">'+escapeHTML(s.name||("Season "+s.season_number))+'</option>').join("");
  }
  $("season-form").addEventListener("submit",async e=>{
    e.preventDefault();try{
      const {error}=await db.from("dw_seasons").insert({show_id:$("season-show").value,season_number:Number($("season-number").value),name:$("season-name").value.trim()||null});
      if(error)throw error;$("season-form").reset();await loadShowsAndSeasons();message("Season created.");
    }catch(err){message(errorText(err),true);}
  });
  $("episode-form").addEventListener("submit",async e=>{
    e.preventDefault();const btn=e.submitter;btn.disabled=true;
    try{
      const seasonId=$("episode-season").value;if(!seasonId)throw new Error("Create a season first.");
      const video=$("episode-video").files[0],image=$("episode-image").files[0];if(!video)throw new Error("Choose an episode video.");
      const season=seasons.find(s=>s.id===seasonId);const show=shows.find(s=>s.id===season?.show_id);
      const base="tv/"+safeName(show?.name||"show")+"/season-"+String(season?.season_number||1).padStart(2,"0")+"/episode-"+String($("episode-number").value).padStart(2,"0");
      const video_path=await upload(video,base+"/episode."+ext(video));
      const image_path=image?await upload(image,base+"/episodeimage."+ext(image)):null;
      const {error}=await db.from("dw_episodes").insert({season_id:seasonId,episode_number:Number($("episode-number").value),name:$("episode-name").value.trim(),description:$("episode-description").value.trim()||null,video_path,image_path});
      if(error)throw error;$("episode-form").reset();message("Episode uploaded and added."); 
    }catch(err){message(errorText(err),true);}finally{btn.disabled=false;}
  });
  checkSession();
})();