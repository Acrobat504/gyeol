# 웹앱용 음원 준비: goaloid-trainer 의 최신 Release 에서 잠긴 음원을 받아 웹사이트 폴더에 넣는다. GitHub Actions(web.yml)에서 실행된다
#   python tools/web_voice.py <사이트 폴더>       음원을 받아 넣기
#   python tools/web_voice.py --changed <사이트 주소>   게시된 웹앱이 없거나 음원 버전이 다르면 go=yes 를 출력
# 브라우저는 GitHub Releases 의 파일을 직접 받을 수 없어서, 웹앱과 같은 사이트에 올려야 한다
# 음원은 잠긴 그대로 옮긴다. 초대 코드는 필요 없고, 이 과정에서 열리지도 않는다
import hashlib, json, os, re, sys, urllib.error, urllib.request

LATEST = os.environ.get("GYEOL_VOICE", "https://github.com/Acrobat504/goaloid-trainer/releases/latest/download/voice.json")
PART = 40 * 1000 * 1000          # 큰 파일은 40MB 조각으로 나눈다. 끊겼을 때 처음부터 다시 받지 않게 하려는 것
NAME = re.compile(r"^[\w-][\w.-]*$", re.A)


def version(url):
    """voice.json 의 버전. 없으면 빈 글자"""
    try:
        with urllib.request.urlopen(url, timeout=60) as r:
            return json.load(r)["version"]
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return ""
        raise


def changed(site):
    try:
        urllib.request.urlopen(site + "index.html", timeout=60).close()
    except urllib.error.HTTPError:
        return True
    return version(LATEST) != version(site + "voice/voice.json")


def main():
    if sys.argv[1] == "--changed":
        return print("go=" + ("yes" if changed(sys.argv[2].rstrip("/") + "/") else "no"))
    out = os.path.join(sys.argv[1], "voice")
    try:
        with urllib.request.urlopen(LATEST, timeout=60) as r:
            m = json.load(r)
    except urllib.error.HTTPError as e:
        if e.code != 404:
            raise
        return print("아직 배포된 음원이 없어요. 웹앱만 올려요")
    if m.get("format") != 1 or not m.get("lock"):
        sys.exit("잠기지 않은 음원이거나 모르는 형식이라 올리지 않아요")
    os.makedirs(out, exist_ok=True)
    for f, x in m["files"].items():
        asset = x.get("asset", f)
        if not NAME.match(f) or not NAME.match(asset):
            sys.exit("파일 이름이 올바르지 않아요")
        if f.endswith(".onnx") and f != "vocoder.onnx" and not x.get("locked"):
            sys.exit(f"{f} 이 잠겨 있지 않아서 올리지 않아요")
        h, n, i, dst = hashlib.sha256(), 0, 0, None
        size = x.get("esize", x["size"])
        split = size > PART
        with urllib.request.urlopen(m["base"] + asset, timeout=120) as r:
            while True:
                left = PART - n % PART if split else 1 << 20
                b = r.read(min(1 << 20, left))
                if not b:
                    break
                if dst is None or (split and n % PART == 0):
                    if dst:
                        dst.close()
                    dst = open(os.path.join(out, asset + (f".{i:03d}" if split else "")), "wb")
                    i += 1
                dst.write(b)
                h.update(b)
                n += len(b)
        if dst:
            dst.close()
        if n != size or h.hexdigest() != x.get("esha", x["sha256"]):
            sys.exit(f"{asset} 이 손상되었어요")
        if split:
            x["parts"] = i
    m.pop("base")
    with open(os.path.join(out, "voice.json"), "w", encoding="utf-8") as fp:
        json.dump(m, fp, ensure_ascii=False)
    print(f"{m['name']} {m['version']} 준비 완료")


if __name__ == "__main__":
    main()
