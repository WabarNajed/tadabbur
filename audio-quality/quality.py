"""Tadabbur reviewed Arabic voice quality profile; preserves source words."""
import re, unicodedata
PROFILE="fasih-tashkeel-v2"
STRONG=set(".!?؟…")
MEDIUM=set(":؛")
WEAK=set("،,")
PUNCT=STRONG|MEDIUM|WEAK|set("\n—–")
def bare(s):
    s=unicodedata.normalize("NFC",s)
    return " ".join("".join(" " if unicodedata.category(c)[0] in "PS" else c for c in s if not unicodedata.combining(c)).split())
def clean(s):
    return " ".join("".join(" " if unicodedata.category(c)[0] in "PS" else c for c in s).split())
def approved_parts(segment):
    raw=segment["text"]; reviewed=segment["speech_text"]
    assert segment.get("speech_reviewed") is True
    assert not any(c in reviewed for c in "﴿﴾۝")
    assert bare(raw)==bare(reviewed), "Reviewed pronunciation text changes source words"
    words=reviewed.split()
    ar=[w for w in words if re.search(r"[\u0621-\u064A]",w)]
    assert ar and sum(any(unicodedata.combining(c) for c in w) for w in ar)/len(ar)>=.80, "Insufficient tashkeel"
    parsed=[]
    for item in re.finditer(r"([^:؛،,.!?؟…\n—–]+)([:؛،,.!?؟…\n—–]*)",reviewed):
        clause=clean(item.group(1)); mark=item.group(2)
        if clause:
            pause=380 if any(c in STRONG for c in mark) else 300 if any(c in MEDIUM for c in mark) else 240 if any(c in WEAK for c in mark) else 160
            parsed.append((clause,pause))
    pending=""; parts=[]
    for clause,pause in parsed:
        merged=(pending+" "+clause).strip()
        if pending and len(merged)>150:
            parts.append((pending,240));pending=""
        for word in clause.split():
            merged=(pending+" "+word).strip()
            if pending and len(merged)>150:
                parts.append((pending,110));pending=""
            pending=(pending+" "+word).strip()
        # merge short phrases around commas to keep the delivery flowing.
        if pending and (pause>=300 or len(pending)>=60):
            parts.append((pending,pause));pending=""
    if pending:parts.append((pending,160))
    if parts:parts[-1]=(parts[-1][0],160)
    assert parts and bare(" ".join(t for t,_ in parts))==bare(raw)
    assert all(0<len(t)<=150 and 100<=p<=380 and not any(unicodedata.category(c)[0] in "PS" for c in t) for t,p in parts)
    return parts
