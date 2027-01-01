// Optional tab-only recording of an already signed-in SyncLab session.
// The user picks the tab via the standard browser sharing dialog. Never accept screens or windows.
import http from 'node:http';
import fs from 'node:fs';
import { root } from './capture.mjs';
const address = '127.0.0.1:44893';
const html = String.raw`<!doctype html><meta charset="utf-8"><title>SyncLab · Local tab capture</title>
<style>body{background:#09090b;color:#fafafa;font:20px system-ui;max-width:760px;margin:12vh auto;padding:30px}button{font:inherit;padding:12px 24px;border-radius:36px;margin-right:12px}p{color:#ddd}video{display:block;width:100%;margin-top:24px}</style>
<h1>SyncLab · Local tab capture</h1><p>Select only the signed-in SyncLab tab. Audio, full screens and windows are excluded. Preview the source before recording.</p>
<button id="source">Select SyncLab tab</button><button disabled id="record">Record</button><button disabled id="stop">Finish</button>
<p id="message"></p><video id="preview" muted autoplay></video>
<script>
const supported=!!navigator.mediaDevices?.getDisplayMedia && !!window.MediaRecorder
message.textContent=supported?'Ready to select a tab':'Browser tab capture unavailable'
source.disabled=!supported
let stream, recorder,clips=[]
source.onclick=async()=>{
try{
stream=await navigator.mediaDevices.getDisplayMedia({audio:false,video:{displaySurface:'browser',frameRate:30},monitorTypeSurfaces:'exclude',selfBrowserSurface:'exclude',surfaceSwitching:'exclude'})
const track=stream.getVideoTracks()[0],s=track.getSettings()
if(s.displaySurface!=='browser'){track.stop();message.textContent='Stopped · source type '+(s.displaySurface||'unspecified')+'';return}
preview.srcObject=stream;message.textContent='Preview · '+s.width+' × '+s.height+' · '+s.frameRate+' fps'
record.disabled=false
}catch(e){message.textContent='Tab capture unavailable · '+e.name}
}
record.onclick=()=>{
clips=[];recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp9',videoBitsPerSecond:8000000})
recorder.ondataavailable=e=>clips.push(e.data)
recorder.onstop=async()=>{let res=await fetch('/capture',{method:'POST',body:new Blob(clips,{type:'video/webm'})});message.textContent=res.ok?'Saved locally':'Capture failed';record.disabled=false;clips=[]}
recorder.start(1000);stopButton.disabled=false;record.disabled=true;message.textContent='Recording the selected tab'
}
const stopButton=document.getElementById('stop')
stopButton.onclick=()=>{recorder.stop();stopButton.disabled=true}
</script>`;
http
  .createServer((req, res) => {
    if (req.headers.host !== address) {
      res.writeHead(403);
      res.end();
      return;
    }
    if (req.method === 'GET' && req.url === '/') {
      res.writeHead(200, {
        'Content-Type': 'text/html',
        'Cache-Control': 'no-store',
        'Content-Security-Policy':
          "default-src 'self'; frame-ancestors 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; media-src blob:",
      });
      res.end(html);
      return;
    }
    if (
      req.method === 'POST' &&
      req.url === '/capture' &&
      req.headers.origin === 'http://' + address &&
      req.headers['content-type'] === 'video/webm' &&
      Number(req.headers['content-length']) < 300000000
    ) {
      const target = fs.createWriteStream(root + 'raw/tab-' + Date.now() + '.webm', {
        flags: 'wx',
      });
      target.on('finish', () => res.end('Saved'));
      target.on('error', () => {
        res.writeHead(500);
        res.end();
      });
      req.pipe(target);
      return;
    }
    res.writeHead(404);
    res.end();
  })
  .listen(44893, '127.0.0.1');
