/* claude.ai 아티팩트(한 파일 웹페이지)로 묶기
 *   node past-tense-garden/tools/build-artifact.js <출력 파일 경로>
 * index.html의 본문에 CSS와 JS를 모두 넣어 한 파일로 만들어요.
 * 원본 파일은 바꾸지 않아요.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const out = process.argv[2];
if (!out) { console.error('출력 파일 경로를 적어 주세요.'); process.exit(1); }

const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'css/style.css'), 'utf8');
const title = (html.match(/<title>([^<]*)<\/title>/) || [])[1] || '과거형 블록 정원';
const body = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>'))
  .replace(/<!-- 역할별 스크립트[^>]*-->\s*/, '')
  .replace(/<script src="[^"]+"><\/script>\s*/g, '');
const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m => m[1]);
const js = scripts.map(src => `/* ==== ${src} ==== */\n` + fs.readFileSync(path.join(ROOT, src), 'utf8')).join('\n');

// 아티팩트 화면에 맞춘 작은 조정: 고정된 밝은 테마, 안전 영역을 포함한 좌우 여백
const extraCss = `
:root { color-scheme: light; }
.screen { padding-left: max(16px, env(safe-area-inset-left, 0px)); padding-right: max(16px, env(safe-area-inset-right, 0px)); }
`;

// 페이지가 다시 게시돼도 진행 중인 회차를 이어서 할 수 있게 상태를 넘겨줘요
const hotGlue = `
/* ==== 아티팩트 이어하기 ==== */
(function () {
  try {
    var h = window.claude && window.claude.hot;
    if (!h) return;
    if (h.snapshot) h.snapshot(function () { return { state: JSON.parse(JSON.stringify(PTG.app.game.state)) }; });
    var go = function (d) { if (d && d.state) PTG.app.restore(d.state); };
    if (h.ready) h.ready(go); else go(h.data || {});
  } catch (e) { /* 이어하기를 못 해도 새 회차는 정상 동작 */ }
})();
`;

const page = `<title>${title}</title>
<meta name="claude:viewport-fit-sides" content="cover">
<meta name="theme-color" content="#a9c6ea">
<style>
${css}
${extraCss}
</style>
${body.trim()}
<script>
${js}
${hotGlue}
</script>
`;
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, page);
console.log(`만들었어요: ${out} (${(page.length / 1024).toFixed(1)} KB)`);
