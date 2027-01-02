// Compiled browser app with a simulated microphone/native model; no provider requests.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {join} from "node:path";
import {createRequire} from "node:module";
const {chromium}=createRequire(import.meta.url)(process.env.ALPHA_PLAYWRIGHT_MODULE||"playwright");
const app="https://alpha.example";
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||"/usr/bin/chromium",args:["--no-sandbox","--disable-dev-shm-usage","--disable-gpu","--single-process"]});
try{
  const page=await browser.newPage({viewport:{width:390,height:844}});
  const external=[],errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/*",async control=>{
    const u=new URL(control.request().url());
    if(u.origin!==app||u.pathname.startsWith("/api/")){external.push(u.pathname);return control.abort();}
    const path=u.pathname==="/"? "index.html":u.pathname.slice(1);
    const mime=path.endsWith(".js")?"application/javascript":path.endsWith(".css")?"text/css":path.endsWith(".svg")?"image/svg+xml":"text/html";
    try{return control.fulfill({contentType:mime,body:await readFile(join("dist",path))});}catch{return control.fulfill({status:404,body:"Not found"});}
  });
  await page.addInitScript(()=>{
    window.prompts=[];window.recognitions=[];window.spoken=[];window.failVoice=true;
    window.LanguageModel={availability:async()=>"available",create:async()=>({prompt:async value=>{window.prompts.push(value);return "Test spoken answer "+window.prompts.length;},destroy(){}})};
    class Recognition {
      start(track){this.track=track;window.recognitions.push(this);this.onstart?.();}
      stop(){this.onend?.();}abort(){this.onend?.();}
      hear(text){this.onresult?.({results:[Object.assign([{transcript:text}],{isFinal:true})]});this.onspeechend?.();}
      fail(code){this.onerror?.({error:code});}
    }
    window.SpeechRecognition=Recognition;window.webkitSpeechRecognition=Recognition;
    window.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};
    Object.defineProperty(window,"speechSynthesis",{value:{
      getVoices:()=>[{voiceURI:"named",name:"UK English Female",lang:"en-GB"}],
      resume(){},cancel(){},addEventListener(){},removeEventListener(){},
      speak(u){window.spoken.push({text:u.text,voice:u.voice?.voiceURI??"default"});setTimeout(()=>{
        if(u.voice&&window.failVoice){window.failVoice=false;u.onerror?.({error:"voice-unavailable"});return;}
        u.onstart?.();u.onend?.();
      },10);}
    }});
    Object.defineProperty(navigator,"mediaDevices",{value:{getUserMedia:async()=>{throw new DOMException("Synthetic default path","NotSupportedError");}}});
  });
  await page.goto(app);
  await page.getByRole("button",{name:"Explore local demo"}).click();
  await page.getByRole("button",{name:"AI model settings"}).click();
  await page.getByRole("button",{name:"Use browser AI"}).click();
  await page.getByText("On-device AI is ready.").waitFor();
  await page.getByRole("button",{name:"AI model settings"}).click();
  await page.getByRole("button",{name:"Start voice call"}).click();
  await page.waitForFunction(()=>window.recognitions.length>=1);
  await page.getByRole("button",{name:"Enable voice conversation context"}).click();
  await page.getByRole("alertdialog").getByRole("button",{name:"Enable voice conversation context"}).click();
  await page.getByText(/Follow-up context on/).waitFor();
  await page.waitForFunction(()=>window.recognitions.length>=2);
  await page.evaluate(()=>window.recognitions.at(-1).hear("Explain the difference between databases and spreadsheets"));
  await page.waitForFunction(()=>window.spoken.some(s=>s.text==="Test spoken answer 1"&&s.voice==="default"));
  await page.waitForFunction(()=>window.recognitions.length>=3);
  await page.evaluate(()=>window.recognitions.at(-1).hear("Explain that in a simpler way"));
  await page.waitForFunction(()=>window.prompts.length===2);
  assert.match((await page.evaluate(()=>window.prompts))[1],/databases and spreadsheets/);
  assert.match((await page.evaluate(()=>window.prompts))[1],/Test spoken answer 1/);
  await page.waitForFunction(()=>window.recognitions.length>=4);
  await page.evaluate(()=>window.recognitions.at(-1).fail("network"));
  await page.getByRole("button",{name:"Retry with default microphone"}).waitFor();
  await page.getByText("Listening paused",{exact:true}).waitFor();
  await page.getByText("View latest answer (private)").click();
  await page.getByText("Test spoken answer 2",{exact:true}).waitFor();
  await page.getByRole("button",{name:"Retry with default microphone"}).click();
  await page.waitForFunction(()=>window.recognitions.length>=5);
  assert.equal(await page.evaluate(()=>window.recognitions.at(-1).track===undefined),true);
  await page.getByRole("button",{name:"End call"}).click();
  await page.getByRole("button",{name:"Start voice call"}).waitFor();
  assert.equal(await page.getByText("View latest answer (private)").count(),0);
  await page.reload();
  const demo=page.getByRole("button",{name:"Explore local demo"});if(await demo.isVisible())await demo.click();
  assert.equal(await page.evaluate(()=>localStorage.getItem("public-call-context.demo")),"yes");
  assert.equal(await page.getByText("Test spoken answer 2",{exact:true}).count(),0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
  console.log("PASS Chromium simulated voice: named voice fallback, contextual second turn, recognition failure recovery, manual default mic retry, private preview, remembered explicit consent, end-call cleanup and mobile bounds.");
}finally{await browser.close();}
