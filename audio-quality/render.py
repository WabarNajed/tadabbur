import sys, os, json, re, types, subprocess, hashlib, time, tempfile, unicodedata
from pathlib import Path
import torch, numpy as np, soundfile as sf
from TTS.tts.configs.xtts_config import XttsConfig
from TTS.tts.models.xtts import Xtts
from quality import approved_parts, PROFILE
MODEL=Path(os.environ["FASIH_MODEL"]).resolve()
manifest=json.loads(Path(sys.argv[1]).read_text())
assert manifest["status"]=="preview-unreviewed-audio"
assert manifest.get("voice_quality_profile")==PROFILE
outdir=Path(sys.argv[2]);outdir.mkdir(parents=True,exist_ok=True)
torch.set_num_threads(min(4,os.cpu_count() or 2))
torch.set_num_interop_threads(1)
def safe_checkpoint(self,path):
    assert not torch.serialization.get_unsafe_globals_in_checkpoint(path)
    ckpt=torch.load(path,map_location="cpu",weights_only=True,mmap=True)["model"]
    for key in list(ckpt):
        if key.startswith("xtts."):
            new=key.removeprefix("xtts.");ckpt[new]=ckpt.pop(key);key=new
        if key.split(".")[0] in {"torch_mel_spectrogram_style_encoder","torch_mel_spectrogram_dvae","dvae"}: del ckpt[key]
    return ckpt
def split(text):
    # Render Arabic commentary only, never Quran or direct divine utterances from hadith.
    assert not any(c in text for c in "﴿﴾۝"), "Qur'an delimiters are not allowed"
    assert manifest.get("narration_revision")==2 and manifest.get("qudsi_policy")=="omit-direct-divine-utterances", "Updated voice review required"
    norm="".join(c for c in unicodedata.normalize("NFKD",text) if not unicodedata.combining(c))
    if re.search(r"(الحديث القدسي|فيما يرويه عن ربه|فيما يروي عن ربه|فيما يرويه عن الله)",norm):
        assert "يمكنك قراءة نص الحديث من الحلقة" in norm, "Review and replace direct qudsi wording before rendering"
        assert not re.search(r"(يقول الله|قال الله|يقول رب|قال رب|فيما يروي)",norm), "Direct divine quotation requires separate review"
    # Break at strong and weak punctuation, but never feed a symbol to inference.
    # Merge very short clauses to reduce unstable monosyllabic generation.
    fragments=[]
    for raw in re.split(r"[:؛،,.!?؟…\n—–]+",text):
        plain=" ".join("".join(" " if unicodedata.category(c)[0] in "PS" else c for c in raw).split())
        if plain:fragments.append(plain)
    pending=""
    for phrase in fragments:
        combined=(pending+" "+phrase).strip()
        if pending and len(pending)>=32 and len(combined)>115:
            yield pending;pending=""
        pending=(pending+" "+phrase).strip()
        if len(pending)>=32:
            words=pending.split();cur=""
            for word in words:
                trial=(cur+" "+word).strip()
                if len(trial)>140 and cur:yield cur;cur=word
                else:cur=trial
            pending=cur
            if len(pending)>=55:yield pending;pending=""
    if pending:yield pending
cfg=XttsConfig();cfg.load_json(str(MODEL/"config.json"))
model=Xtts.init_from_config(cfg);model.get_compatible_checkpoint_state_dict=types.MethodType(safe_checkpoint,model)
model.load_checkpoint(cfg,checkpoint_path=str(MODEL/"model.pth"),vocab_path=str(MODEL/"vocab.json"),use_deepspeed=False)
assert not torch.serialization.get_unsafe_globals_in_checkpoint(MODEL/"speaker_latents.pt")
latent=torch.load(MODEL/"speaker_latents.pt",map_location="cpu",weights_only=True)
output={k:v for k,v in manifest.items() if k!="segments"}
output["segments"]=[]
with torch.inference_mode():
    for idx,seg in enumerate(manifest["segments"]):
        if seg["type"]=="ayah":
            assert 1<=seg["surah"]<=114 and 1<=seg["start"]<=seg["end"]<=286
            output["segments"].append(seg);continue
        assert seg["type"]=="commentary"
        with tempfile.TemporaryDirectory() as td:
            paths=[];length=0
            list(split(seg["text"])) # keep the existing sacred-text guard
            for j,(chunk,pause_ms) in enumerate(approved_parts(seg)):
                torch.manual_seed(42+idx*100+j)
                t=time.time()
                assert chunk and all(unicodedata.category(c)[0] not in "PS" for c in chunk), "Punctuation must never reach inference"
                res=model.inference(chunk,"ar",latent["gpt_cond_latent"],latent["speaker_embedding"],temperature=.55,repetition_penalty=2.2,speed=.95,enable_text_splitting=False)
                data=np.asarray(res["wav"],dtype=np.float32)
                assert len(data)>5000 and np.all(np.isfinite(data)) and np.max(np.abs(data))>0.001 and len(data)<24_000*40
                # Don’t change the voice; add only a small natural inter-sentence pause.
                data=np.r_[data*.84,np.zeros(round(24*pause_ms),dtype=np.float32)]
                f=Path(td)/f"part-{j:03d}.wav";sf.write(f,data,24000);paths.append(f);length+=len(data)
                print(f"segment {idx} chunk {j}: {len(data)/24000:.1f}s generated in {time.time()-t:.1f}s",flush=True)
            assert paths
            filelist=Path(td)/"list";filelist.write_text("\n".join("file '"+str(f)+"'" for f in paths))
            name=f"commentary-{idx:03d}.mp3";dst=outdir/name
            subprocess.run(["ffmpeg","-nostdin","-y","-loglevel","error","-f","concat","-safe","0","-i",str(filelist),"-c:a","libmp3lame","-b:a","128k",str(dst)],check=True)
        output["segments"].append({**seg,"file":name,"duration":round(length/24000,3),"sha256":hashlib.sha256(dst.read_bytes()).hexdigest()})
output["render_complete"]=True
(outdir/"manifest.json").write_text(json.dumps(output,ensure_ascii=False,indent=2))
print("All narration segments rendered; review still required.")
