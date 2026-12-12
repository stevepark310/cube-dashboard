# CUBE Quant Dashboard (Password Protected)

CUBE 퀀트 자동매매 통합 대시보드의 **암호화 스냅샷** 공개 배포입니다.

- 사이트: https://stevepark310.github.io/cube-dashboard/
- 스냅샷 생성: 2026-12-12 11:11:29 KST (SNAP v3.0)
- 본문은 `payload.bin` 에 **PBKDF2-SHA256(600,000회) + AES-GCM 256** 으로 암호화되어 있고,
  비밀번호를 입력하면 브라우저(WebCrypto)에서만 복호화됩니다.
- 평문 HTML·포트폴리오 데이터는 이 저장소에 포함되어 있지 않습니다.
