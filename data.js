/* Gym12 — 静的データ（器具・種目・動作ガイド） */
(function (root) {
  const CATS = [
    { id: 'push', name: '押す', color: '#E0703A' },
    { id: 'pull', name: '引く', color: '#3577C9' },
    { id: 'knee', name: '脚・膝', color: '#2B9A64' },
    { id: 'hip', name: 'もも裏・股関節', color: '#8457C2' },
    { id: 'core', name: '体幹', color: '#C99312' },
    { id: 'arm', name: '腕', color: '#CC4A6E' },
  ];
  const LEG_CATS = ['knee', 'hip'];

  const MUSCLES = {
    chest: '大胸筋', delt_f: '三角筋前部', delt_s: '三角筋中部', delt_r: '三角筋後部',
    lats: '広背筋', back_mid: '僧帽筋・菱形筋', biceps: '上腕二頭筋', triceps: '上腕三頭筋',
    forearm: '前腕', quads: '大腿四頭筋', glutes: '臀筋', hams: 'ハムストリングス',
    adductors: '内転筋', abductors: '中臀筋・外転筋', abs: '腹直筋', obliques: '腹斜筋', calves: 'ふくらはぎ',
  };

  // kind: machine=24枠で使う / prep=準備用（24枠の外）
  // defaultStatus: available | unconfirmed  （プレート式・チン/ディップ・ダンベル・ケーブルは本人確認待ち）
  const MACHINES = [
    { id: 'm8478', name: 'ショルダープレス', photos: ['8478'], defaultStatus: 'available' },
    { id: 'm8489', name: 'ショルダープレス（ISO-LATERAL・プレート式）', photos: ['8489'], defaultStatus: 'unconfirmed' },
    { id: 'm8479', name: 'シーテッドロー', photos: ['8479'], defaultStatus: 'available' },
    { id: 'm8481', name: 'リアデルト／フライ兼用機', photos: ['8481'], defaultStatus: 'available' },
    { id: 'm8482', name: 'チン／ディップ（アシスト）', photos: ['8482'], defaultStatus: 'unconfirmed' },
    { id: 'm8483', name: 'ラットプルダウン／ロー兼用機', photos: ['8483'], defaultStatus: 'available' },
    { id: 'm8484', name: 'ラットプル', photos: ['8484'], defaultStatus: 'available' },
    { id: 'm8486', name: 'インクラインチェストプレス（プレート式）', photos: ['8486'], defaultStatus: 'unconfirmed' },
    { id: 'm8488', name: 'D.Y.ロー（ISO-LATERAL・プレート式）', photos: ['8488'], defaultStatus: 'unconfirmed' },
    { id: 'm8491', name: 'ハックスクワット', photos: ['8491'], defaultStatus: 'unconfirmed' },
    { id: 'm8494', name: 'ダンベルラック', photos: ['8494', '8495'], defaultStatus: 'unconfirmed' },
    { id: 'm8500', name: 'ケーブルマシン', photos: ['8500'], defaultStatus: 'unconfirmed' },
    { id: 'm8501', name: 'バイセップスカール', photos: ['8501'], defaultStatus: 'available' },
    { id: 'm8502', name: 'トライセップスプレス', photos: ['8502'], defaultStatus: 'available' },
    { id: 'm8503', name: 'レッグエクステンション', photos: ['8503'], defaultStatus: 'available' },
    { id: 'm8504', name: 'シーテッドレッグカール', photos: ['8504', '8505'], defaultStatus: 'available' },
    { id: 'm8506', name: 'レッグプレス', photos: ['8506'], defaultStatus: 'available' },
    { id: 'm8507', name: 'ヒップアダクション／アブダクション', photos: ['8507'], defaultStatus: 'available' },
    { id: 'm8508', name: 'ロータリートルソー', photos: ['8508'], defaultStatus: 'available' },
    { id: 'm8509', name: 'アブドミナルクランチ', photos: ['8509'], defaultStatus: 'available' },
  ];

  const PREP = [
    { id: '8475', name: 'バイク', note: 'ウォームアップ用。24枠の外で任意に使う。' },
    { id: '8487', name: 'ストレッチ設備', note: '開始前・終了後のストレッチ用。' },
  ];

  const REF_PHOTOS = [
    { id: '8480', name: 'バイセップス系／要確認' }, { id: '8485', name: 'ロー系／要確認' },
    { id: '8490', name: '脚用マシン候補／要確認' }, { id: '8492', name: '脚用マシン候補／要確認' },
    { id: '8493', name: 'ベンチエリア' }, { id: '8496', name: '可変ベンチ' },
    { id: '8497', name: 'プレス台候補／要確認' }, { id: '8498', name: 'パッド付き台／要確認' },
    { id: '8499', name: 'ラック・プレート' }, { id: '8511', name: '背面伸展候補／要確認' },
  ];

  const G = (identify, adjust, start, move, back, avoid) => ({ identify, adjust, start, move, back, avoid });

  // pose: 動作見本（figure.js で描画）。enabled=初期状態で抽選対象（動作ガイド確認済み）
  const EXERCISES = [
    // ---- 押す
    { id: 'shoulder_press', name: 'ショルダープレス', cat: 'push', machines: ['m8478', 'm8489'],
      primary: ['delt_f', 'delt_s'], secondary: ['triceps', 'chest'], enabled: true,
      guide: G('説明板に「ショルダープレス」。座って頭上へ押し上げる機械。', 'グリップが肩の高さに来るよう座面を合わせる。', '背中をパッドにつけ、肘を下げてグリップを握る。', '肘を伸ばしながら頭上へ押し上げる。', '肘が肩の高さに戻るまでゆっくり下ろす。', '腰を反らす／肘を完全にロックする／反動で押す。'),
      pose: 'shoulderPress' },
    { id: 'fly', name: 'フライ', cat: 'push', machines: ['m8481'],
      primary: ['chest'], secondary: ['delt_f'], enabled: true,
      guide: G('リアデルトと兼用の機械。説明板の「フライ」側の図を確認。', 'ハンドルが胸の高さになるよう座面を調整。ハンドル位置をフライ用に。', '胸を張り、腕を横に開いてハンドルを持つ。', '腕で大きな円を描くように胸の前で閉じる。', '胸が伸びるところまでゆっくり開く。', '肩をすくめる／肘を大きく曲げて押す／開きすぎる。'),
      pose: 'fly' },
    { id: 'incline_press', name: 'インクラインチェストプレス', cat: 'push', machines: ['m8486'],
      primary: ['chest', 'delt_f'], secondary: ['triceps'], enabled: false,
      guide: G('青い説明板「INCLINE CHEST PRESS」のプレート式。', 'グリップが胸の上部の高さに来るよう座面を合わせる。プレートは左右同じ重さに。', '背中をつけ、肘を曲げてグリップを胸の横で握る。', '斜め上へ押し出す。', '胸の横まで戻す。プレートがぶつからない位置で止める。', '腰を浮かす／肩をすくめる／片側だけで押す。'),
      pose: 'inclinePress' },
    { id: 'dip', name: 'ディップ（アシスト）', cat: 'push', machines: ['m8482'],
      primary: ['triceps', 'chest'], secondary: ['delt_f'], enabled: false,
      guide: G('説明板に「チン／ディップ」。膝パッドで補助を受ける機械。', '補助重量を選び、膝パッドに膝を乗せる。', 'ディップバーを握り、腕を伸ばして体を支える。', '肘を後ろに曲げて体を沈め、押し戻す。', '肘を伸ばして元の高さへ。', '肩が耳に近づく／深く沈みすぎる／反動を使う。'),
      pose: 'dip' },
    // ---- 引く
    { id: 'seated_row', name: 'シーテッドロー', cat: 'pull', machines: ['m8479', 'm8483'],
      primary: ['back_mid', 'lats'], secondary: ['biceps', 'delt_r'], enabled: true,
      guide: G('説明板に「シーテッドロー」。胸パッドがある座位の機械。', '腕を伸ばしてグリップに届く位置に胸パッドを合わせる。', '胸をパッドにつけ、腕を前に伸ばしてグリップを握る。', '肘を後方へ引き、肩甲骨を寄せる。', '上体を振らずに腕を伸ばして戻す。', '上体を後ろへ倒して引く／肩をすくめる。'),
      pose: 'seatedRow' },
    { id: 'lat_pull', name: 'ラットプル', cat: 'pull', machines: ['m8484', 'm8483'],
      primary: ['lats'], secondary: ['biceps', 'back_mid'], enabled: true,
      guide: G('説明板に「ラットプル」。頭上のバー／ハンドルを引き下ろす。', '太ももパッドで脚が固定される高さに合わせる。', '腕を伸ばして頭上のグリップを握り、胸を張る。', '肘を下へ引き、胸の上部へ下ろす。', '腕が伸びるまでゆっくり戻す。', '首の後ろへ引く／体を大きく後ろへ倒す。'),
      pose: 'latPull' },
    { id: 'rear_delt', name: 'リアデルト', cat: 'pull', machines: ['m8481'],
      primary: ['delt_r'], secondary: ['back_mid'], enabled: true,
      guide: G('フライと兼用の機械。説明板の「リアデルト」側の図を確認。', '胸をパッド側にして座る。ハンドルが肩の高さになるよう調整。', '腕を前に伸ばしてハンドルを持つ。', '腕を伸ばしたまま横へ大きく開く。', '前でそろうまでゆっくり戻す。', '肘を曲げて引く／肩をすくめる／反動を使う。'),
      pose: 'rearDelt' },
    { id: 'dy_row', name: 'D.Y.ロー', cat: 'pull', machines: ['m8488'],
      primary: ['back_mid', 'lats'], secondary: ['biceps', 'delt_r'], enabled: false,
      guide: G('HAMMER STRENGTHの縦長説明板「ISO-LATERAL D.Y. ROW」。プレート式。', '胸パッドに胸をつけ、腕を伸ばしてグリップに届く座面高にする。', '胸をつけたまま腕を前下方へ伸ばしてグリップを握る。', '肘を後ろへ引き上げる。', '腕を伸ばして戻す。', '胸パッドから離れる／腰を反らす。'),
      pose: 'dyRow' },
    { id: 'chin', name: 'チン（アシスト）', cat: 'pull', machines: ['m8482'],
      primary: ['lats'], secondary: ['biceps'], enabled: false,
      guide: G('説明板に「チン／ディップ」。膝パッドで補助を受ける。', '補助重量を選び、膝パッドに膝を乗せる。', '頭上のバーを握り、腕を伸ばす。', '肘を下げ、あごがバーに近づくまで体を引き上げる。', '腕が伸びるまでゆっくり下りる。', '反動で振る／首だけ前へ出す。'),
      pose: 'chin' },
    // ---- 脚・膝
    { id: 'leg_ext', name: 'レッグエクステンション', cat: 'knee', machines: ['m8503'],
      primary: ['quads'], secondary: [], enabled: true,
      guide: G('説明板に「レッグエクステンション」。すねの前にパッドがある。', '膝を機械の回転軸に合わせ、すねパッドを足首の上に。', '背中をつけ、手すりを握って座る。', '膝を伸ばして脚を前に上げる。', 'ゆっくり膝を曲げて戻す。', '腰が浮く／勢いで蹴り上げる／膝をロックして止める。'),
      pose: 'legExt' },
    { id: 'leg_press', name: 'レッグプレス', cat: 'knee', machines: ['m8506'],
      primary: ['quads', 'glutes'], secondary: ['hams', 'adductors'], enabled: true,
      guide: G('説明板に「レッグプレス」。足を板に置いて押す。', '膝が約90度になるよう背もたれ・座面を合わせる。', '足を肩幅で板に置き、背中をつける。', '足裏全体で板を押し、脚を伸ばす。', '膝を曲げて元の位置まで戻す。', '膝を完全に伸ばしきる／膝が内側に入る／腰が浮く。'),
      pose: 'legPress' },
    { id: 'hack_squat', name: 'ハックスクワット', cat: 'knee', machines: ['m8491'],
      primary: ['quads', 'glutes'], secondary: ['hams'], enabled: false,
      guide: G('説明ラベルに「ハックスクワット」。斜めの背当てと肩パッド。', '肩パッドの下に肩を入れ、足を板の中央に置く。', '背中をつけて立ち、セーフティを外す。', '膝を曲げてしゃがみ、足で押して立ち上がる。', 'ゆっくりしゃがむ位置まで戻す。', 'かかとが浮く／膝が内側に入る／深すぎる。'),
      pose: 'hackSquat' },
    // ---- もも裏・股関節
    { id: 'leg_curl', name: 'シーテッドレッグカール', cat: 'hip', machines: ['m8504'],
      primary: ['hams'], secondary: ['calves'], enabled: true,
      guide: G('説明板に「シーテッドレッグカール」。ふくらはぎの下と太ももの上にパッド。', '膝を回転軸に合わせ、脚パッドを足首の上（ふくらはぎ下）へ。太ももパッドで固定。', '脚を前に伸ばした状態で座る。', '膝を曲げて、かかとを下・後ろへ円を描くように引く。', 'ゆっくり脚を伸ばして戻す。', '腰が浮く／反動で戻す。'),
      pose: 'legCurl' },
    { id: 'hip_abd', name: 'ヒップアブダクション', cat: 'hip', machines: ['m8507'],
      primary: ['abductors'], secondary: ['glutes'], enabled: true,
      guide: G('「もも（内・外）」の説明板。アブダクション＝外へ開く。', 'パッドを太ももの外側に当てる設定にする。', '背中をつけて座り、脚を閉じる。', '太ももで外側へ開く。', 'ゆっくり閉じる。おもりを落とさない。', '上体を前に倒す／勢いで開閉する。'),
      pose: 'hipAbd' },
    { id: 'hip_add', name: 'ヒップアダクション', cat: 'hip', machines: ['m8507'],
      primary: ['adductors'], secondary: [], enabled: true,
      guide: G('「もも（内・外）」の説明板。アダクション＝内へ閉じる。', 'パッドを太ももの内側に当て、無理なく開く範囲に設定。', '背中をつけて座り、脚を開いた状態から始める。', '太ももで内側へ閉じる。', 'ゆっくり開く。開きすぎない。', '腰が浮く／反動で閉じる。'),
      pose: 'hipAdd' },
    // ---- 体幹
    { id: 'rotary_torso', name: 'ロータリートルソー', cat: 'core', machines: ['m8508'],
      primary: ['obliques'], secondary: ['abs'], enabled: true,
      guide: G('「腹（横）」の説明板。座って上体をひねる機械。', '回転の開始位置と可動域を選び、脚パッドで下半身を固定。', '胸パッドに腕を添えて背筋を伸ばす。', 'おへそから上体を横へひねる。左右両方行う。', 'ゆっくり正面へ戻す。', '勢いでひねる／可動域を広げすぎる。'),
      pose: 'rotaryTorso', unilateral: true },
    { id: 'ab_crunch', name: 'アブドミナルクランチ', cat: 'core', machines: ['m8509'],
      primary: ['abs'], secondary: ['obliques'], enabled: true,
      guide: G('説明板に「アブドミナルクランチ」。上体を前に丸める機械。', 'ハンドル／肩パッドが肩の位置に合うよう座面を調整。', '背中をつけ、ハンドルを握る。', 'おへそをのぞき込むように上体を丸める。', 'ゆっくり起こして戻す。', '腕の力で引く／首だけ曲げる。'),
      pose: 'abCrunch' },
    // ---- 腕
    { id: 'biceps_curl', name: 'バイセップスカール', cat: 'arm', machines: ['m8501'],
      primary: ['biceps'], secondary: ['forearm'], enabled: true,
      guide: G('説明パネルに「バイセップス・カール」。腕を乗せるパッドがある。', '肘を回転軸に合わせ、上腕をパッドに乗せる座面高にする。', '腕を前に伸ばしてグリップを握る。', '肘を曲げてグリップを肩へ近づける。', 'ゆっくり腕を伸ばして戻す。', '肘がパッドから浮く／上体を反らす。'),
      pose: 'bicepsCurl' },
    { id: 'triceps_press', name: 'トライセップスプレス', cat: 'arm', machines: ['m8502'],
      primary: ['triceps'], secondary: [], enabled: true,
      guide: G('説明パネルに「トライセップス・プレス」。', 'グリップが胸の横に来るよう座面を合わせる。', '背筋を伸ばし、肘を曲げてグリップを握る。', '肘を伸ばして下へ押す。', '肘が胸の高さまで戻るようにゆっくり上げる。', '肩をすくめる／体を前に倒して押す。'),
      pose: 'tricepsPress' },
    { id: 'db_curl', name: 'ダンベルカール', cat: 'arm', machines: ['m8494'],
      primary: ['biceps'], secondary: ['forearm'], enabled: false,
      guide: G('ダンベルラック（8494・8495）。ベンチや周囲のスペースを確認。', '左右同じ重さのダンベルを選ぶ。', '立つか座り、腕を下ろしてダンベルを持つ。', '肘を体の横に固定したまま曲げて持ち上げる。', 'ゆっくり下ろす。', '肘が前後に動く／上体の反動を使う。'),
      pose: 'dbCurl' },
    { id: 'cable_pushdown', name: 'ケーブルプレスダウン', cat: 'arm', machines: ['m8500'],
      primary: ['triceps'], secondary: [], enabled: false,
      guide: G('ケーブル種目表（8500）の機械。上のプーリーにバー／ロープを付ける。', 'プーリーを最上部にし、アタッチメントを確認。', '肘を体の横につけ、胸の前でグリップを握る。', '肘から先だけを動かして下へ押し下げる。', '前腕が床と平行くらいまで戻す。', '肘が体から離れる／体重をかけて押す。'),
      pose: 'pushdown' },
  ];

  const FEEL = [{ id: 'hard', label: 'キツかった' }, { id: 'normal', label: '普通' }, { id: 'easy', label: '楽だった' }];
  const ACH = [
    { id: 'done', label: 'ちゃんとこなせた' }, { id: 'little', label: '少しサボった' },
    { id: 'medium', label: 'まあまあサボった' }, { id: 'impossible', label: '無理だった' },
  ];
  const REASONS = [
    { id: 'load', label: '負荷・疲れ' }, { id: 'crowd', label: '混雑' }, { id: 'time', label: '時間不足' },
    { id: 'unclear', label: '動きが不明' }, { id: 'pain', label: '痛み' }, { id: 'other', label: 'その他' },
  ];

  const DATA = { CATS, LEG_CATS, MUSCLES, MACHINES, PREP, REF_PHOTOS, EXERCISES, FEEL, ACH, REASONS };
  if (typeof module !== 'undefined' && module.exports) module.exports = DATA;
  else root.GymData = DATA;
})(typeof window !== 'undefined' ? window : globalThis);
