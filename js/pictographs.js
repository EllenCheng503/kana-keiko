/**
 * pictographs.js — 92 字專屬彩色「圖像諧音記憶」向量插畫引擎 (v7.0)
 * 依據認知心理學「雙重編碼理論 (Dual Coding Theory)」與王可樂圖像諧音法設計：
 * 將抽象假名筆畫轉化為具體彩色視覺畫面，並支援「假名字形重疊透視 (Shape Overlay)」！
 */
(function () {
  'use strict';

  // 溫暖柔和的 Apple 插畫底色主題
  const PALETTES = {
    warm:   { bg: '#FFF7ED', ring: '#FDBA74', ink: '#EA580C', sub: '#FB923C' },
    sky:    { bg: '#EFF6FF', ring: '#93C5FD', ink: '#2563EB', sub: '#60A5FA' },
    mint:   { bg: '#ECFDF5', ring: '#6EE7B7', ink: '#059669', sub: '#34D399' },
    rose:   { bg: '#FFF1F2', ring: '#FDA4AF', ink: '#E11D48', sub: '#FB7185' },
    violet: { bg: '#F5F3FF', ring: '#C4B5FD', ink: '#7C3AED', sub: '#A78BFA' },
    amber:  { bg: '#FEFCE8', ring: '#FDE047', ink: '#CA8A04', sub: '#FACC15' }
  };

  // 針對高頻核心與易混淆假名精繪專屬幾何插畫場景（座標空間 160x160）
  const CUSTOM_SCENES = {
    // ===== 平假名 46 字專屬視覺圖像 =====
    'あ': { p: 'rose',   svg: `<circle cx="84" cy="96" r="34" fill="#FFE4E6" stroke="#FB7185" stroke-width="5"/><path d="M44 52 H116 M76 30 Q72 82 82 126" stroke="#E11D48" stroke-width="6" stroke-linecap="round" fill="none"/><circle cx="95" cy="92" r="7" fill="#E11D48"/>`, tag: '張嘴喊「啊(a)」' },
    'い': { p: 'sky',    svg: `<path d="M54 42 Q48 84 62 118 L70 104" stroke="#2563EB" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M104 52 Q112 78 108 106" stroke="#60A5FA" stroke-width="9" stroke-linecap="round" fill="none"/><circle cx="54" cy="28" r="6" fill="#2563EB"/><circle cx="104" cy="38" r="6" fill="#60A5FA"/>`, tag: '兩人並排站「衣/以(i)」' },
    'う': { p: 'amber',  svg: `<path d="M66 30 L94 38" stroke="#CA8A04" stroke-width="8" stroke-linecap="round"/><path d="M42 74 L80 48 L118 74" stroke="#EA580C" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" fill="#FFEDD5"/><path d="M52 74 Q98 68 92 124" stroke="#CA8A04" stroke-width="7" stroke-linecap="round" fill="none"/>`, tag: '屋頂遮雨「屋(u)」' },
    'え': { p: 'mint',   svg: `<circle cx="78" cy="28" r="8" fill="#059669"/><path d="M48 58 H106 L54 114 Q80 94 114 118" stroke="#059669" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`, tag: '邁步奔跑喊「欸(e)」' },
    'お': { p: 'mint',   svg: `<circle cx="74" cy="100" r="22" fill="#D1FAE5" stroke="#10B981" stroke-width="5"/><line x1="74" y1="32" x2="74" y2="100" stroke="#059669" stroke-width="6" stroke-linecap="round"/><path d="M74 32 L104 42 L74 52 Z" fill="#EF4444"/><circle cx="118" cy="56" r="8" fill="#F59E0B"/>`, tag: '一桿進洞「喔(o)」右上球點' },

    'か': { p: 'warm',   svg: `<path d="M38 66 H88 Q92 108 74 122 L62 112 M64 34 L48 122" stroke="#EA580C" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M112 56 Q124 72 118 86" stroke="#3B82F6" stroke-width="7" stroke-linecap="round" fill="none"/><circle cx="118" cy="96" r="4" fill="#3B82F6"/>`, tag: '出力流汗「加(ka)」油' },
    'き': { p: 'amber',  svg: `<circle cx="82" cy="108" r="24" fill="#FEF08A" stroke="#CA8A04" stroke-width="7"/><circle cx="82" cy="108" r="8" fill="#FEFCE8"/><line x1="76" y1="30" x2="84" y2="84" stroke="#CA8A04" stroke-width="8" stroke-linecap="round"/><line x1="52" y1="46" x2="104" y2="40" stroke="#EA580C" stroke-width="7" stroke-linecap="round"/><line x1="50" y1="64" x2="106" y2="58" stroke="#EA580C" stroke-width="7" stroke-linecap="round"/>`, tag: '兩橫齒像「鑰匙 Key → ki」' },
    'く': { p: 'sky',    svg: `<circle cx="114" cy="80" r="28" fill="#DBEAFE"/><circle cx="108" cy="72" r="5" fill="#1E3A8A"/><path d="M92 44 L46 80 L92 116" fill="#FACC15" stroke="#CA8A04" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`, tag: '小鳥尖嘴「咕咕(ku)」叫' },
    'け': { p: 'violet', svg: `<rect x="38" y="36" width="22" height="88" rx="6" fill="#DDD6FE" stroke="#7C3AED" stroke-width="5"/><rect x="76" y="36" width="44" height="88" rx="6" fill="#EDE9FE" stroke="#7C3AED" stroke-width="5"/><line x1="70" y1="66" x2="124" y2="66" stroke="#7C3AED" stroke-width="6" stroke-linecap="round"/>`, tag: '兩扇門推「開(ke)」' },
    'こ': { p: 'rose',   svg: `<path d="M48 52 Q80 42 112 52 L98 62" stroke="#E11D48" stroke-width="8" stroke-linecap="round" fill="none"/><path d="M46 106 Q80 120 114 106" stroke="#E11D48" stroke-width="8" stroke-linecap="round" fill="none"/><ellipse cx="80" cy="80" rx="28" ry="14" fill="#FFE4E6"/>`, tag: '上下兩唇張「口(ko)」' },

    'さ': { p: 'mint',   svg: `<line x1="46" y1="54" x2="112" y2="46" stroke="#059669" stroke-width="8" stroke-linecap="round"/><line x1="74" y1="30" x2="88" y2="86" stroke="#059669" stroke-width="8" stroke-linecap="round"/><path d="M54 96 Q78 128 106 112" stroke="#10B981" stroke-width="7" stroke-linecap="round" fill="none"/>`, tag: '只有一橫！拔刀「颯(sa)」' },
    'し': { p: 'rose',   svg: `<rect x="46" y="72" width="68" height="62" rx="10" fill="#FCE7F3" stroke="#EC4899" stroke-width="4"/><circle cx="64" cy="118" r="6" fill="#831843"/><circle cx="82" cy="120" r="6" fill="#831843"/><circle cx="98" cy="116" r="6" fill="#831843"/><path d="M72 24 V98 Q72 124 108 102" stroke="#E11D48" stroke-width="9" stroke-linecap="round" fill="none"/>`, tag: '彎彎吸管「吸(shi)」珍奶' },
    'す': { p: 'warm',   svg: `<line x1="40" y1="50" x2="120" y2="50" stroke="#EA580C" stroke-width="7" stroke-linecap="round"/><path d="M84 28 V88 C84 108 60 108 60 88 C60 72 84 72 84 92 Q84 118 70 132" stroke="#EA580C" stroke-width="7" stroke-linecap="round" fill="none"/><circle cx="72" cy="88" r="14" fill="#FFF" stroke="#FB7185" stroke-width="4"/>`, tag: '魚板捲漩渦吃「壽司(su)」' },
    'せ': { p: 'sky',    svg: `<circle cx="80" cy="80" r="46" fill="#DBEAFE" stroke="#60A5FA" stroke-width="3" stroke-dasharray="5 4"/><path d="M38 64 H120 M98 38 V84 L88 78 M56 42 V108 Q56 120 112 116" stroke="#2563EB" stroke-width="7" stroke-linecap="round" fill="none"/>`, tag: '漢字「世」少一筆 → せかい(se)' },
    'そ': { p: 'amber',  svg: `<path d="M52 38 H106 L48 80 H112 Q66 96 86 128" stroke="#CA8A04" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" fill="none"/><polygon points="96,24 114,38 96,46" fill="#F59E0B"/>`, tag: 'Z 字閃電穿「梭(so)」' },

    'た': { p: 'warm',   svg: `<line x1="36" y1="54" x2="82" y2="50" stroke="#EA580C" stroke-width="7" stroke-linecap="round"/><line x1="60" y1="32" x2="44" y2="120" stroke="#EA580C" stroke-width="7" stroke-linecap="round"/><path d="M84 74 H120 M84 112 Q102 120 122 112" stroke="#F97316" stroke-width="7" stroke-linecap="round" fill="none"/>`, tag: '十＋こ＝漢字「太(ta)」' },
    'ち': { p: 'amber',  svg: `<polygon points="88,78 132,96 88,124" fill="#FDE047" stroke="#CA8A04" stroke-width="4"/><circle cx="104" cy="100" r="4" fill="#CA8A04"/><path d="M44 48 H108 M74 28 L60 84 Q98 68 104 102 Q108 124 72 128" stroke="#D97706" stroke-width="8" stroke-linecap="round" fill="none"/>`, tag: '長得像 5，大口「吃(chi)」起司' },
    'つ': { p: 'sky',    svg: `<path d="M32 118 H128" stroke="#93C5FD" stroke-width="6" stroke-linecap="round"/><path d="M36 68 Q94 40 116 78 Q126 112 78 120" stroke="#2563EB" stroke-width="10" stroke-linecap="round" fill="#DBEAFE"/><circle cx="108" cy="54" r="5" fill="#60A5FA"/>`, tag: '捲起大海浪 Tsunami → tsu' },
    'て': { p: 'rose',   svg: `<circle cx="84" cy="88" r="34" fill="#FFE4E6"/><path d="M40 48 H118 Q72 68 76 104 Q80 126 110 124" stroke="#E11D48" stroke-width="8" stroke-linecap="round" fill="none"/>`, tag: '手掌心弧線，日文「手(te)」' },
    'と': { p: 'violet', svg: `<path d="M62 34 L78 76" stroke="#EF4444" stroke-width="8" stroke-linecap="round"/><path d="M114 58 Q52 72 56 106 Q60 128 116 120" stroke="#7C3AED" stroke-width="8" stroke-linecap="round" fill="none"/>`, tag: '小刺扎進腳趾 Toe → to' },

    'な': { p: 'warm',   svg: `<path d="M36 50 H76 M58 32 L44 92 M104 42 L118 54 M96 64 V108 C96 122 72 122 72 108 C72 96 106 98 118 114" stroke="#EA580C" stroke-width="7" stroke-linecap="round" fill="none"/>`, tag: '十字下打繩結「拿(na)」穩' },
    'に': { p: 'mint',   svg: `<path d="M48 38 Q42 80 50 122 L58 108" stroke="#059669" stroke-width="8" stroke-linecap="round" fill="none"/><line x1="78" y1="58" x2="118" y2="58" stroke="#10B981" stroke-width="8" stroke-linecap="round"/><line x1="78" y1="104" x2="120" y2="104" stroke="#10B981" stroke-width="8" stroke-linecap="round"/>`, tag: '左人旁＋右「二」，二讀作 ni' },
    'ぬ': { p: 'amber',  svg: `<ellipse cx="80" cy="116" rx="48" ry="18" fill="#FEF08A" stroke="#CA8A04" stroke-width="4"/><path d="M52 40 L68 106 M96 38 Q104 108 52 108 Q36 92 68 68 Q116 48 118 96 C118 116 96 116 98 100 C100 88 122 96 128 110" stroke="#D97706" stroke-width="6.5" stroke-linecap="round" fill="none"/>`, tag: '打結的拉麵 Noodle → nu' },
    'ね': { p: 'warm',   svg: `<polygon points="44,42 54,24 64,42" fill="#FDBA74"/><polygon points="82,42 92,24 102,42" fill="#FDBA74"/><path d="M54 34 V124 M38 62 L68 52 L42 98 Q88 54 104 94 C110 116 88 120 90 104 C92 92 116 98 126 112" stroke="#EA580C" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`, tag: '右下捲貓尾巴 → ねこ(ne)' },
    'の': { p: 'rose',   svg: `<circle cx="80" cy="82" r="42" fill="#FFE4E6" stroke="#FDA4AF" stroke-width="4"/><path d="M84 42 Q76 96 54 108 Q36 106 42 76 Q52 40 94 46 Q126 54 106 114" stroke="#E11D48" stroke-width="8" stroke-linecap="round" fill="none"/>`, tag: '一筆畫圓禁止符號 NO → no' },

    'は': { p: 'sky',    svg: `<path d="M46 38 Q42 82 48 120 L56 108 M74 58 H120 M98 36 V108 C98 122 76 122 76 108 C76 96 108 98 122 114" stroke="#2563EB" stroke-width="7" stroke-linecap="round" fill="none"/>`, tag: '右邊「一橫」，張嘴哈哈(ha)' },
    'ひ': { p: 'amber',  svg: `<circle cx="62" cy="54" r="5" fill="#CA8A04"/><circle cx="98" cy="54" r="5" fill="#CA8A04"/><path d="M38 50 L60 46 Q46 118 82 120 Q114 120 104 46 L122 68" stroke="#D97706" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`, tag: '彎彎笑臉口袋「嘻嘻(hi)」' },
    'ふ': { p: 'sky',    svg: `<polygon points="26,124 68,52 92,52 134,124" fill="#DBEAFE"/><polygon points="58,68 68,52 92,52 102,68 88,76 74,68" fill="#FFFFFF"/><path d="M72 28 L90 36 M68 62 Q98 84 82 114 Q68 124 62 110 M42 88 L32 108 M116 86 L128 108" stroke="#1D4ED8" stroke-width="7" stroke-linecap="round" fill="none"/>`, tag: '輪廓就像「富士山 Fuji → fu」' },
    'へ': { p: 'mint',   svg: `<polygon points="24,116 68,56 136,116" fill="#D1FAE5"/><path d="M30 104 L68 58 L130 108" stroke="#059669" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`, tag: '一筆爬小山坡「嘿(he)」' },
    'ほ': { p: 'warm',   svg: `<path d="M44 38 Q40 82 46 120 M72 46 H120 M72 68 H120 M98 46 V108 C98 122 76 122 76 108 C76 96 108 98 122 114" stroke="#EA580C" stroke-width="7" stroke-linecap="round" fill="none"/><path d="M68 34 L96 20 L124 34" stroke="#FB923C" stroke-width="5" stroke-linecap="round" fill="none"/>`, tag: '右邊「兩橫」像屋頂暖「和(ho)」' },

    'ま': { p: 'rose',   svg: `<path d="M44 50 H116 M48 74 H112 M82 32 V108 C82 124 56 124 56 108 C56 96 96 98 114 116" stroke="#E11D48" stroke-width="7.5" stroke-linecap="round" fill="none"/>`, tag: '左無直豎！張開雙手的「媽(ma)」' },
    'み': { p: 'violet', svg: `<path d="M50 42 H88 L56 108 C42 120 34 96 54 86 C82 74 114 88 122 108 M104 68 L94 124" stroke="#7C3AED" stroke-width="7.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`, tag: '草寫 21 / 高音譜號 Mi → mi' },
    'む': { p: 'mint',   svg: `<path d="M42 52 H86 M66 32 V92 C66 108 46 108 46 92 C46 78 66 78 66 96 Q66 122 104 120 Q120 118 116 98 M112 46 L124 60" stroke="#059669" stroke-width="7" stroke-linecap="round" fill="none"/>`, tag: '牛尾巴繞圈＋牛鈴 → 哞(mu)' },
    'め': { p: 'sky',    svg: `<ellipse cx="80" cy="84" rx="48" ry="26" fill="#DBEAFE"/><circle cx="80" cy="84" r="14" fill="#93C5FD"/><path d="M52 40 L70 108 M98 38 Q106 110 52 108 Q36 92 70 68 Q118 50 112 114" stroke="#1D4ED8" stroke-width="7" stroke-linecap="round" fill="none"/>`, tag: '日文眼睛「目(me)」尾巴不打結' },
    'も': { p: 'rose',   svg: `<circle cx="84" cy="90" r="36" fill="#FFE4E6"/><path d="M74 30 Q66 98 84 122 Q108 126 112 96 M46 60 H102 M46 82 H104" stroke="#E11D48" stroke-width="7.5" stroke-linecap="round" fill="none"/>`, tag: '就是漢字「毛(mo)」！' },

    'や': { p: 'sky',    svg: `<path d="M36 68 Q94 44 114 66 Q124 84 96 92 M90 34 L94 52 M60 38 L78 124" stroke="#2563EB" stroke-width="7.5" stroke-linecap="round" fill="none"/>`, tag: '圓潤版漢字「也(ya)」' },
    'ゆ': { p: 'warm',   svg: `<path d="M58 22 Q52 12 60 6 M82 22 Q76 12 84 6 M106 22 Q100 12 108 6" stroke="#FB923C" stroke-width="4" stroke-linecap="round" fill="none"/><path d="M46 46 V108 Q64 50 106 58 Q126 74 106 104 Q88 118 68 106 M88 34 L82 128" stroke="#EA580C" stroke-width="7.5" stroke-linecap="round" fill="none"/>`, tag: '溫泉暖簾的「ゆ(湯 yu)」' },
    'よ': { p: 'violet', svg: `<circle cx="68" cy="110" r="18" fill="#EDE9FE" stroke="#8B5CF6" stroke-width="4"/><path d="M84 56 H118 M84 32 V108 C84 122 58 122 58 108 C58 96 96 96 118 114" stroke="#7C3AED" stroke-width="7.5" stroke-linecap="round" fill="none"/>`, tag: '溜溜球 Yo-yo → yo' },

    'ら': { p: 'rose',   svg: `<ellipse cx="74" cy="34" rx="10" ry="16" fill="#FFE4E6" stroke="#FB7185" stroke-width="4"/><path d="M68 28 L92 40 M58 58 L54 92 Q96 72 108 100 Q114 124 72 126" stroke="#E11D48" stroke-width="7.5" stroke-linecap="round" fill="none"/>`, tag: '兔耳＋圓肚跳啦啦(ra)' },
    'り': { p: 'mint',   svg: `<path d="M56 40 V88 L66 76 M102 36 Q108 92 84 126" stroke="#059669" stroke-width="8.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`, tag: '漢字「利(ri)」的立刀旁 刂' },
    'る': { p: 'amber',  svg: `<path d="M50 38 H102 L56 80 Q114 68 114 104 C114 126 74 128 74 108 C74 96 96 96 102 114" stroke="#D97706" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" fill="none"/><circle cx="88" cy="110" r="12" fill="#FEF08A" stroke="#EA580C" stroke-width="3"/>`, tag: '尾巴「有打圈 Loop」→ る(ru)' },
    'れ': { p: 'violet', svg: `<path d="M54 34 V124 M38 62 L68 52 L42 98 Q88 50 100 94 Q106 120 126 108" stroke="#7C3AED" stroke-width="7.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`, tag: '尾巴往外甩敬「禮(re)」' },
    'ろ': { p: 'sky',    svg: `<path d="M50 38 H102 L56 80 Q116 68 114 104 Q112 126 68 124" stroke="#2563EB" stroke-width="8.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`, tag: '像 3 不打圈！平順馬「路(ro)」' },

    'わ': { p: 'warm',   svg: `<path d="M54 34 V124 M38 62 L68 52 L42 98 Q98 46 114 86 Q120 116 88 122" stroke="#EA580C" stroke-width="7.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`, tag: '右邊大圓弧張嘴「哇(wa)」' },
    'を': { p: 'sky',    svg: `<path d="M44 46 H106 M74 30 L56 80 Q86 68 92 98 M116 74 Q56 88 58 114 Q62 128 114 122" stroke="#2563EB" stroke-width="7" stroke-linecap="round" fill="none"/>`, tag: '受詞專用助詞（讀音同 o）' },
    'ん': { p: 'mint',   svg: `<path d="M84 32 L50 116 Q76 76 92 98 Q102 122 126 96" stroke="#059669" stroke-width="9" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`, tag: '長得就像英文字母 n → 鼻音 n' },

    // ===== 片假名四大魔王＋重點字方向強化圖解 =====
    'シ': { p: 'sky',    svg: `<line x1="40" y1="48" x2="62" y2="56" stroke="#2563EB" stroke-width="8" stroke-linecap="round"/><line x1="36" y1="76" x2="58" y2="84" stroke="#2563EB" stroke-width="8" stroke-linecap="round"/><path d="M48 122 Q88 106 122 48" stroke="#059669" stroke-width="9" stroke-linecap="round" fill="none"/><polygon points="126,38 110,48 126,58" fill="#059669"/>`, tag: '左兩橫點＋由下往上微笑挑 ↗ (shi)' },
    'ツ': { p: 'amber',  svg: `<line x1="50" y1="38" x2="58" y2="62" stroke="#D97706" stroke-width="8" stroke-linecap="round"/><line x1="78" y1="36" x2="86" y2="60" stroke="#D97706" stroke-width="8" stroke-linecap="round"/><path d="M118 42 Q104 94 54 124" stroke="#E11D48" stroke-width="9" stroke-linecap="round" fill="none"/><polygon points="44,128 64,126 54,112" fill="#E11D48"/>`, tag: '上兩直雨點＋由上往下撇 ↙ (tsu)' },
    'ソ': { p: 'violet', svg: `<line x1="52" y1="42" x2="64" y2="68" stroke="#7C3AED" stroke-width="8.5" stroke-linecap="round"/><path d="M114 42 Q98 96 52 124" stroke="#E11D48" stroke-width="9" stroke-linecap="round" fill="none"/><polygon points="42,128 62,126 52,112" fill="#E11D48"/>`, tag: '上一短直點＋由上往下撇 ↙ (so)' },
    'ン': { p: 'mint',   svg: `<line x1="44" y1="52" x2="68" y2="64" stroke="#059669" stroke-width="8.5" stroke-linecap="round"/><path d="M48 120 Q92 104 122 48" stroke="#2563EB" stroke-width="9" stroke-linecap="round" fill="none"/><polygon points="126,38 110,48 126,58" fill="#2563EB"/>`, tag: '左上橫點＋由下往上挑 ↗ (n)' }
  };

  function escapeXml(str) {
    return String(str || '').replace(/[&<>"']/g, ch => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
  }

  /**
   * 為任何假名生成專屬彩色「圖像諧音 × 漢字演化」雙重編碼視覺卡 SVG
   */
  function renderSVG(item, showOverlay = true) {
    if (!item) return '';

    const scene = CUSTOM_SCENES[item.kana];
    if (scene) {
      const pal = PALETTES[scene.p] || PALETTES.sky;
      const overlayHtml = showOverlay
        ? `<text x="80" y="92" text-anchor="middle" dominant-baseline="central" font-size="96" font-weight="700" font-family="Noto Sans JP, Hiragino Sans, sans-serif" fill="${pal.ink}" opacity="0.16">${escapeXml(item.kana)}</text>`
        : '';

      return `
        <svg class="picto-svg" viewBox="0 0 160 160" width="100%" height="100%" role="img" aria-label="${escapeXml(scene.tag)}">
          <rect x="4" y="4" width="152" height="152" rx="26" fill="${pal.bg}" stroke="${pal.ring}" stroke-width="2"/>
          ${overlayHtml}
          ${scene.svg}
        </svg>
      `;
    }

    // 片假名（漢字楷書偏旁演化）與進階音（濁音／拗音）專屬結構拆解圖卡
    if (item.set === 'base' && item.script === 'k' && item.lore) {
      const pal = PALETTES.sky;
      const kanji = item.lore[0];
      return `
        <svg class="picto-svg" viewBox="0 0 160 160" width="100%" height="100%" role="img" aria-label="漢字偏旁拆解">
          <rect x="4" y="4" width="152" height="152" rx="26" fill="${pal.bg}" stroke="${pal.ring}" stroke-width="2"/>
          <text x="50" y="84" text-anchor="middle" dominant-baseline="central" font-size="56" font-weight="600" font-family="Noto Sans TC, serif" fill="#94A3B8">${escapeXml(kanji)}</text>
          <path d="M78 82 H96 M90 75 L98 82 L90 89" stroke="#2563EB" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
          <circle cx="122" cy="82" r="28" fill="#DBEAFE"/>
          <text x="122" y="84" text-anchor="middle" dominant-baseline="central" font-size="48" font-weight="700" font-family="Noto Sans JP, sans-serif" fill="#1D4ED8">${escapeXml(item.kana)}</text>
          <text x="80" y="136" text-anchor="middle" font-size="12.5" font-weight="600" fill="#1E40AF">取漢字「${escapeXml(kanji)}」偏旁 → ${escapeXml(item.romaji)}</text>
        </svg>
      `;
    }

    // 濁音・半濁音・拗音公式圖解
    const pal = item.set === 'daku' ? PALETTES.violet : PALETTES.mint;
    const badge = item.set === 'daku' ? '加點變音・免背新字形' : 'い段＋小字單拍合成';
    return `
      <svg class="picto-svg" viewBox="0 0 160 160" width="100%" height="100%">
        <rect x="4" y="4" width="152" height="152" rx="26" fill="${pal.bg}" stroke="${pal.ring}" stroke-width="2"/>
        <text x="80" y="76" text-anchor="middle" dominant-baseline="central" font-size="${item.kana.length > 1 ? 50 : 68}" font-weight="700" font-family="Noto Sans JP, sans-serif" fill="${pal.ink}">${escapeXml(item.kana)}</text>
        <text x="80" y="132" text-anchor="middle" font-size="12" font-weight="600" fill="${pal.ink}">${badge}</text>
      </svg>
    `;
  }

  window.KanaPictographs = {
    renderSVG,
    hasCustomOverlay: (item) => !!(item && CUSTOM_SCENES[item.kana])
  };
})();
