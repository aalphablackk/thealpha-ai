// Run against the compiled production bundle with Playwright and Chromium.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {join} from "node:path";
import {createRequire} from "node:module";
const {chromium}=createRequire(import.meta.url)(process.env.ALPHA_PLAYWRIGHT_MODULE||"playwright");
const app="https://alpha.example";
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||"/usr/bin/chromium",args:["--no-sandbox","--disable-dev-shm-usage","--disable-gpu","--single-process"]});
try {
  const page=await browser.newPage({viewport:{width:390,height:844}});
  page.setDefaultTimeout(10000);
  const errors=[], external=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.route("**/*",async control=>{
    const u=new URL(control.request().url());
    if(u.origin!==app || u.pathname.startsWith("/api/")) {
      external.push(u.origin+u.pathname);
      return control.abort();
    }
    const path=u.pathname==="/"?"index.html":u.pathname.slice(1);
    const type=path.endsWith(".js")?"application/javascript":path.endsWith(".css")?"text/css":path.endsWith(".svg")?"image/svg+xml":"text/html";
    try{return await control.fulfill({contentType:type,body:await readFile(join("dist",path))});}
    catch{return control.fulfill({status:404,body:"Not found"});}
  });
  await page.addInitScript(()=>{
    window.alphaPrompts=[];
    window.LanguageModel={availability:async()=>"available",create:async()=>({
      prompt:async value=>{window.alphaPrompts.push(value);return "Local test answer "+window.alphaPrompts.length;},
      destroy(){}
    })};
  });
  await page.goto(app);
  await page.getByRole("button",{name:"Explore local demo"}).click();
  const send=async text=>{
    await page.getByPlaceholder("Ask Alpha…").fill(text);
    await page.getByRole("button",{name:"Send",exact:true}).click();
  };
  await send("Call me Alpha");
  await page.getByText(/Saved to private memory. I’ll call you Alpha/).waitFor();
  await send("hello");
  await page.getByText("Hi Alpha. What’s on your mind?").waitFor();
  await send("Add project WriteMuse");
  await page.getByText(/Saved project: WriteMuse/).waitFor();
  await send("What are we working on now?");
  await page.getByText(/These are recorded items, not background jobs/).waitFor();
  await page.getByText("WriteMuse · Open",{exact:true}).first().waitFor();
  await send("What about WriteMuse?");
  await page.getByText(/saved Project Laboratory record/).waitFor();
  await send("What's next?");
  await page.getByText(/No next steps recorded/).last().waitFor();
  await send("Mark project WriteMuse as in progress");
  await page.getByRole("alertdialog").getByRole("button",{name:"Cancel"}).click();
  await page.getByText("Project kept unchanged.").waitFor();
  await send("Mark project WriteMuse as in progress");
  await page.getByRole("alertdialog").getByRole("button",{name:"Update project"}).click();
  await page.getByText(/Saved project status: WriteMuse → In progress/).waitFor();
  await send("Show my applications");
  await page.getByText(/not verified submissions/).waitFor();
  await send("And interviews?");
  await page.getByText(/No matching application records/).last().waitFor();
  await send("What did we discuss about WriteMuse?");
  await page.getByText(/not a fresh status check/).waitFor();
  await page.getByRole("button",{name:"AI model settings"}).click();
  await page.getByRole("button",{name:"Use browser AI"}).click();
  await page.getByText("On-device AI is ready.").waitFor();
  await send("private: FIRST_PRIVATE_QUESTION");
  await page.getByText("Local test answer 1",{exact:true}).waitFor();
  await send("private: Continue with that");
  await page.getByText("Local test answer 2",{exact:true}).waitFor();
  const prompts=await page.evaluate(()=>window.alphaPrompts);
  assert.match(prompts[1],/FIRST_PRIVATE_QUESTION/);
  assert.match(prompts[1],/Local test answer 1/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  // Explicit memory and workspace survive reload; private model replies do not.
  await page.reload();
  const demo=page.getByRole("button",{name:"Explore local demo"});
  if(await demo.isVisible()) await demo.click();
  await page.getByPlaceholder("Ask Alpha…").waitFor();
  assert.equal(await page.getByText("FIRST_PRIVATE_QUESTION",{exact:true}).count(),0);
  await send("hello");
  await page.getByText("Hi Alpha. What’s on your mind?").waitFor();
  await send("What are we working on now?");
  await page.getByText(/These are recorded items, not background jobs/).waitFor();
  await page.getByText("WriteMuse · In progress",{exact:true}).first().waitFor();
  await send("Forget my preferred name");
  await page.getByRole("button",{name:"Forget fact"}).waitFor();
  await page.getByRole("button",{name:"Cancel",exact:true}).click();
  await page.getByText("Memory kept.",{exact:true}).waitFor();
  await send("Forget my preferred name");
  await page.getByRole("button",{name:"Forget fact"}).click();
  await page.getByText("Forgot the saved fact: Preferred name",{exact:true}).waitFor();
  await send("What is my preferred name?");
  await page.getByText("No matching saved memory yet.",{exact:true}).waitFor();
  await page.setViewportSize({width:1440,height:900});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(external,[]);
  assert.deepEqual(errors,[]);
  console.log("PASS compiled production UI: private memory and work/history recall, local model continuity, reload persistence and privacy, no external requests, mobile/desktop bounds.");
}finally{await browser.close();}
