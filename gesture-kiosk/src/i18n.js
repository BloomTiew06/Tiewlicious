// All text the customer sees, in English, Bahasa Melayu and Chinese.
// t('key', { var: value }) fills in {var} placeholders.

export const LANGS = [
  { id: 'en', short: 'EN', name: 'English', hint: 'Continue in English' },
  { id: 'ms', short: 'BM', name: 'Bahasa Melayu', hint: 'Teruskan dalam Bahasa Melayu' },
  { id: 'zh', short: '中文', name: '中文', hint: '以中文继续' },
];

const TEXT = {
  // top bar
  gestureRef: { en: 'Gesture Guide', ms: 'Panduan Isyarat', zh: '手势指南' },
  activate: { en: 'Activate Gesture', ms: 'Aktifkan Isyarat', zh: '启用手势' },
  cancelOrder: { en: 'Cancel order', ms: 'Batal pesanan', zh: '取消订单' },

  // cancel order box
  cancelTitle: { en: 'Cancel this order?', ms: 'Batalkan pesanan ini?', zh: '取消此订单？' },
  cancelBody: {
    en: 'Your {items} will be removed and the kiosk goes back to the start.',
    ms: '{items} dalam pesanan anda akan dibuang dan kiosk kembali ke permulaan.',
    zh: '您的 {items}餐点将被移除，并返回首页。',
  },
  cancelBodyEmpty: {
    en: 'The kiosk goes back to the start, where you can choose a language again.',
    ms: 'Kiosk akan kembali ke permulaan, di mana anda boleh memilih bahasa semula.',
    zh: '将返回首页，您可以重新选择语言。',
  },
  cancelYes: { en: 'Yes, cancel order', ms: 'Ya, batalkan pesanan', zh: '是，取消订单' },
  cancelNo: { en: 'No, keep ordering', ms: 'Tidak, teruskan memesan', zh: '否，继续点餐' },
  keepOrdering: { en: 'Keep ordering', ms: 'Teruskan memesan', zh: '继续点餐' },
  pick1or2Cancel: {
    en: 'Show 1 to cancel the order or 2 to keep ordering',
    ms: 'Tunjukkan 1 untuk batal atau 2 untuk terus memesan',
    zh: '伸出 1 取消订单，伸出 2 继续点餐',
  },
  pickLanguage: { en: 'Pick a language', ms: 'Pilih bahasa', zh: '选择语言' },

  // shared
  toPress: { en: 'to press', ms: 'untuk tekan', zh: '按下' },
  or: { en: 'or', ms: 'atau', zh: '或' },
  back: { en: 'Back', ms: 'Kembali', zh: '返回' },
  pageOf: { en: 'Page {p} of {n}', ms: 'Halaman {p} daripada {n}', zh: '第 {p} / {n} 页' },
  palmNextPage: {
    en: 'Open palm for next page',
    ms: 'Tapak tangan untuk halaman seterusnya',
    zh: '张开手掌翻页',
  },
  items: {
    en: ({ n }) => `${n} ${n === 1 ? 'item' : 'items'}`,
    ms: ({ n }) => `${n} item`,
    zh: ({ n }) => `${n} 件`,
  },
  orderEmpty: { en: 'Your order is empty', ms: 'Pesanan anda kosong', zh: '您的订单是空的' },
  previousPage: { en: 'Previous page', ms: 'Halaman sebelumnya', zh: '上一页' },

  // gesture names and bottom reference
  g_number: { en: 'Numbers', ms: 'Nombor', zh: '数字' },
  g_thumbs_up: { en: 'Thumbs up', ms: 'Ibu jari ke atas', zh: '竖起拇指' },
  g_thumbs_down: { en: 'Thumbs down', ms: 'Ibu jari ke bawah', zh: '拇指向下' },
  g_fist: { en: 'Fist', ms: 'Penumbuk', zh: '握拳' },
  g_open_palm: { en: 'Open palm', ms: 'Tapak tangan', zh: '张开手掌' },
  notUsed: { en: 'Not used here', ms: 'Tidak digunakan', zh: '此处不适用' },
  startOrdering: { en: 'Start ordering', ms: 'Mula memesan', zh: '开始点餐' },
  close: { en: 'Close', ms: 'Tutup', zh: '关闭' },
  pickFood: { en: 'Pick food', ms: 'Pilih makanan', zh: '选择食物' },
  reviewOrder: { en: 'Review order', ms: 'Semak pesanan', zh: '查看订单' },
  openIt: { en: 'Open it', ms: 'Buka', zh: '打开' },
  cancel: { en: 'Cancel', ms: 'Batal', zh: '取消' },
  categories: { en: 'Categories', ms: 'Kategori', zh: '类别' },
  nextPage: { en: 'Next page', ms: 'Halaman seterusnya', zh: '下一页' },
  pickCategory: { en: 'Pick category', ms: 'Pilih kategori', zh: '选择类别' },
  showIt: { en: 'Show it', ms: 'Tunjukkan', zh: '显示' },
  backToFood: { en: 'Back to food', ms: 'Kembali ke makanan', zh: '返回食物' },
  pick5: { en: 'Pick 5', ms: 'Pilih 5', zh: '选 5' },
  pickOption: { en: 'Pick an option', ms: 'Pilih pilihan', zh: '选择选项' },
  addToOrder: { en: 'Add to order', ms: 'Tambah ke pesanan', zh: '加入订单' },
  pressIt: { en: 'Press it', ms: 'Tekan', zh: '按下' },
  pickLine: { en: 'Pick a line', ms: 'Pilih item', zh: '选择项目' },
  placeOrder: { en: 'Place order', ms: 'Buat pesanan', zh: '下单' },
  changeIt: { en: 'Change it', ms: 'Ubah', zh: '修改' },
  moreFood: { en: 'More food', ms: 'Tambah makanan', zh: '继续点餐' },
  goToPayment: { en: 'Go to payment', ms: 'Ke pembayaran', zh: '去付款' },
  changeOrder: { en: 'Change order', ms: 'Ubah pesanan', zh: '修改订单' },
  pick1or2: { en: 'Pick 1 or 2', ms: 'Pilih 1 atau 2', zh: '选 1 或 2' },
  payThisWay: { en: 'Pay this way', ms: 'Bayar cara ini', zh: '用此方式付款' },

  // camera view
  handSeen: { en: 'Hand seen', ms: 'Tangan dikesan', zh: '已检测到手' },
  noCameraPreview: {
    en: 'No camera in this preview',
    ms: 'Tiada kamera dalam pratonton ini',
    zh: '此预览没有摄像头',
  },
  startingCamera: { en: 'Starting camera…', ms: 'Memulakan kamera…', zh: '正在启动摄像头…' },
  connectingCamera: {
    en: 'Connecting to camera…',
    ms: 'Menyambung ke kamera…',
    zh: '正在连接摄像头…',
  },
  notRecorded: { en: 'Not recorded', ms: 'Tidak dirakam', zh: '不会录制' },
  holdHandBox: {
    en: 'Hold your hand in the box',
    ms: 'Letakkan tangan dalam kotak',
    zh: '请把手放在框内',
  },

  // timeout banner
  timeoutTitle: {
    en: 'No gesture seen. Camera turns off in {s} s',
    ms: 'Tiada gerak isyarat. Kamera dimatikan dalam {s} saat',
    zh: '未检测到手势，摄像头将在 {s} 秒后关闭',
  },
  timeoutBody: {
    en: 'Show any gesture to keep gestures on. Touch still works.',
    ms: 'Tunjukkan sebarang gerak isyarat untuk terus menggunakannya. Sentuhan masih berfungsi.',
    zh: '做任何手势即可继续使用。触屏仍然可用。',
  },

  // welcome and language (shown before a language is chosen)
  chooseLanguage: { en: 'Choose your language' },
  chooseLanguageOther: { en: 'Pilih bahasa  ·  选择语言' },

  // consent
  consentTitle: {
    en: 'Order with hand gestures?',
    ms: 'Pesan dengan gerak isyarat tangan?',
    zh: '使用手势点餐？',
  },
  consentLead: {
    en: 'Browse and choose food without touching the screen. You can switch between gestures and touch at any time.',
    ms: 'Lihat dan pilih makanan tanpa menyentuh skrin. Anda boleh bertukar antara gerak isyarat dan sentuhan pada bila-bila masa.',
    zh: '无需触摸屏幕即可浏览和选择食物。您可以随时在手势和触屏之间切换。',
  },
  consentPrivacy: {
    en: 'If you say yes, the camera above this screen turns on and watches for your hand only. A small camera view at the bottom shows what it sees. The video is used to read your gestures in real time and is not kept.',
    ms: 'Jika anda bersetuju, kamera di atas skrin ini akan dihidupkan dan hanya memerhati tangan anda. Paparan kamera kecil di bahagian bawah menunjukkan apa yang dilihatnya. Video hanya digunakan untuk membaca gerak isyarat anda secara langsung dan tidak disimpan.',
    zh: '如果您同意，屏幕上方的摄像头将开启，只识别您的手。屏幕底部的小窗口会显示摄像头看到的画面。视频仅用于实时识别手势，不会被保存。',
  },
  yesGestures: { en: 'Yes, use gestures', ms: 'Ya, guna gerak isyarat', zh: '是，使用手势' },
  noTouch: { en: 'No, use touch only', ms: 'Tidak, sentuhan sahaja', zh: '否，仅使用触屏' },
  changeLanguage: { en: 'Change language', ms: 'Tukar bahasa', zh: '更改语言' },

  // gesture guide
  guideTitle: { en: 'How to use gestures', ms: 'Cara guna gerak isyarat', zh: '如何使用手势' },
  guideLead: {
    en: 'Hold your hand about an arm’s length from the screen.',
    ms: 'Letakkan tangan kira-kira sepanjang lengan dari skrin.',
    zh: '请将手放在离屏幕约一臂远的位置。',
  },
  guide_number: { en: 'Highlight a box', ms: 'Serlahkan kotak', zh: '选中方框' },
  guide_number_how: {
    en: 'Show 1, 2, 3 or 4 fingers. Each box has its number in the corner',
    ms: 'Tunjukkan 1, 2, 3 atau 4 jari. Setiap kotak ada nombor di sudutnya',
    zh: '伸出 1、2、3 或 4 根手指。每个方框的角落都有编号',
  },
  guide_thumbs_up: { en: 'Press it', ms: 'Tekan', zh: '确认选择' },
  guide_thumbs_up_how: {
    en: 'Hold a thumbs up for 1 second. With nothing highlighted it presses the main button',
    ms: 'Tahan ibu jari ke atas selama 1 saat. Jika tiada kotak diserlahkan, butang utama ditekan',
    zh: '竖起拇指保持 1 秒。如果没有选中方框，则按下主按钮',
  },
  guide_thumbs_down: { en: 'Cancel or go back', ms: 'Batal atau kembali', zh: '取消或返回' },
  guide_thumbs_down_how: {
    en: 'Hold a thumbs down for 1 second. It clears the highlight first',
    ms: 'Tahan ibu jari ke bawah selama 1 saat. Serlahan dibatalkan dahulu',
    zh: '拇指向下保持 1 秒。会先取消选中',
  },
  guide_fist: { en: 'Change food category', ms: 'Tukar kategori makanan', zh: '切换食物类别' },
  guide_fist_how: {
    en: 'Hold a fist for 1 second. The categories get numbers 1 to 5 (open palm is 5)',
    ms: 'Tahan penumbuk selama 1 saat. Kategori diberi nombor 1 hingga 5 (tapak tangan ialah 5)',
    zh: '握拳保持 1 秒。类别会显示编号 1 至 5（张开手掌为 5）',
  },
  guide_open_palm: { en: 'More food', ms: 'Lebih banyak makanan', zh: '更多食物' },
  guide_open_palm_how: {
    en: 'Hold an open palm for 1 second for the next page. After the last page it goes back to page 1',
    ms: 'Tahan tapak tangan selama 1 saat untuk halaman seterusnya. Selepas halaman terakhir, ia kembali ke halaman 1',
    zh: '张开手掌保持 1 秒翻到下一页。最后一页之后会回到第 1 页',
  },
  backToMyOrder: { en: 'Back to my order', ms: 'Kembali ke pesanan', zh: '返回我的订单' },

  // menu and item
  fistTag: { en: 'Fist', ms: 'Penumbuk', zh: '握拳' },
  pickRange: { en: 'Pick 1–5', ms: 'Pilih 1–5', zh: '选 1–5' },
  setOption: {
    en: 'Make it a set (fries and a drink)',
    ms: 'Jadikan set (kentang goreng dan minuman)',
    zh: '升级套餐（薯条和饮料）',
  },
  alaCarte: { en: 'Ala carte', ms: 'Ala carte', zh: '单点' },
  quantity: { en: 'Quantity', ms: 'Kuantiti', zh: '数量' },
  oneLess: { en: 'One less', ms: 'Kurang satu', zh: '减一' },
  oneMore: { en: 'One more', ms: 'Tambah satu', zh: '加一' },
  removeFromOrder: { en: 'Remove from order', ms: 'Buang daripada pesanan', zh: '从订单中移除' },
  add: { en: 'Add', ms: 'Tambah', zh: '加入' },
  update: { en: 'Update', ms: 'Kemas kini', zh: '更新' },

  // review
  yourOrder: { en: 'Your order', ms: 'Pesanan anda', zh: '您的订单' },
  setWith: {
    en: 'Set with fries and a drink',
    ms: 'Set dengan kentang goreng dan minuman',
    zh: '套餐（含薯条和饮料）',
  },
  change: { en: 'Change', ms: 'Ubah', zh: '修改' },
  total: { en: 'Total', ms: 'Jumlah', zh: '总计' },

  // confirm
  step2of2: { en: 'Step 2 of 2', ms: 'Langkah 2 daripada 2', zh: '第 2 步，共 2 步' },
  readyToPay: { en: 'Ready to pay?', ms: 'Sedia untuk bayar?', zh: '准备付款？' },
  stillChange: {
    en: 'You can still change your order.',
    ms: 'Anda masih boleh mengubah pesanan.',
    zh: '您仍可修改订单。',
  },
  yesPayment: { en: 'Yes, go to payment', ms: 'Ya, ke pembayaran', zh: '是，去付款' },
  noChange: { en: 'No, change my order', ms: 'Tidak, ubah pesanan', zh: '否，修改订单' },

  // payment
  tapCard: {
    en: 'Tap your card or phone on the reader below',
    ms: 'Ketik kad atau telefon anda pada pembaca di bawah',
    zh: '请在下方读卡器上感应您的卡或手机',
  },
  sending: { en: 'Sending your order…', ms: 'Menghantar pesanan anda…', zh: '正在提交订单…' },
  howPay: {
    en: 'How would you like to pay?',
    ms: 'Bagaimana anda mahu membayar?',
    zh: '您想如何付款？',
  },
  cardEwallet: { en: 'Card or e-wallet', ms: 'Kad atau e-dompet', zh: '银行卡或电子钱包' },
  payHere: { en: 'Pay here on the reader', ms: 'Bayar di sini pada pembaca', zh: '在此读卡器付款' },
  payCounter: { en: 'Pay at counter', ms: 'Bayar di kaunter', zh: '柜台付款' },
  cashCard: {
    en: 'Cash or card with staff',
    ms: 'Tunai atau kad dengan kakitangan',
    zh: '由员工收取现金或刷卡',
  },

  // done
  orderPlaced: { en: 'Order placed', ms: 'Pesanan dibuat', zh: '下单成功' },
  yourNumber: { en: 'Your order number is', ms: 'Nombor pesanan anda ialah', zh: '您的订单号码是' },
  doneCounter: {
    en: 'Pay at the counter, then watch the screen above it for your number.',
    ms: 'Bayar di kaunter, kemudian lihat skrin di atasnya untuk nombor anda.',
    zh: '请到柜台付款，然后留意柜台上方屏幕显示您的号码。',
  },
  doneCard: {
    en: 'Watch the screen above the counter. Your number lights up when your food is ready.',
    ms: 'Lihat skrin di atas kaunter. Nombor anda akan menyala apabila makanan siap.',
    zh: '请留意柜台上方的屏幕。餐点准备好时，您的号码会亮起。',
  },
  finish: {
    en: 'Finish · back to start in {s} s',
    ms: 'Selesai · kembali ke awal dalam {s} saat',
    zh: '完成 · {s} 秒后返回首页',
  },

  // pop-up messages (toasts)
  byTouch: { en: 'by touch', ms: 'melalui sentuhan', zh: '触屏操作' },
  byGesture: { en: 'by gesture', ms: 'melalui isyarat', zh: '手势操作' },
  added: { en: 'Added {qty} × {name}', ms: '{qty} × {name} ditambah', zh: '已加入 {qty} × {name}' },
  orderUpdated: { en: 'Order updated', ms: 'Pesanan dikemas kini', zh: '订单已更新' },
  emptyChooseFirst: {
    en: 'Your order is empty. Choose an item first',
    ms: 'Pesanan anda kosong. Pilih item dahulu',
    zh: '您的订单是空的，请先选择食物',
  },
  show1or2: {
    en: 'Show 1 or 2 fingers to choose how to pay',
    ms: 'Tunjukkan 1 atau 2 jari untuk pilih cara bayaran',
    zh: '伸出 1 或 2 根手指选择付款方式',
  },
  onlyOnePage: {
    en: 'There is only one page here',
    ms: 'Hanya ada satu halaman di sini',
    zh: '此处只有一页',
  },
  cameraOff: {
    en: 'Camera off. Tap Activate Gesture to use it again',
    ms: 'Kamera dimatikan. Tekan Aktifkan Isyarat untuk guna semula',
    zh: '摄像头已关闭。点击“启用手势”即可重新使用',
  },
  gesturesReady: { en: 'Gestures ready', ms: 'Gerak isyarat sedia', zh: '手势已就绪' },
  removed: {
    en: 'Removed from your order',
    ms: 'Dibuang daripada pesanan',
    zh: '已从订单中移除',
  },
  noNumber: {
    en: 'There is no {n} to choose here',
    ms: 'Tiada nombor {n} untuk dipilih di sini',
    zh: '此处没有 {n} 号可选',
  },
  fistOnMenu: {
    en: 'Make a fist on the menu to change category',
    ms: 'Buat penumbuk di menu untuk tukar kategori',
    zh: '在菜单页握拳可切换类别',
  },
  showNumberCategory: {
    en: 'Show a number to pick a category',
    ms: 'Tunjukkan nombor untuk pilih kategori',
    zh: '伸出手指选择类别',
  },
  notAvailable: {
    en: 'That option is not available',
    ms: 'Pilihan itu tidak tersedia',
    zh: '该选项不可用',
  },
};

const CATEGORY_NAMES = {
  burgers: { ms: 'Burger', zh: '汉堡' },
  chicken: { ms: 'Ayam', zh: '鸡肉' },
  sides: { ms: 'Sampingan', zh: '小食' },
  drinks: { ms: 'Minuman', zh: '饮料' },
  desserts: { ms: 'Pencuci mulut', zh: '甜点' },
};

// [name, description] per item. English comes from kiosk.js.
const ITEM_TEXT = {
  b1: {
    ms: ['Burger Daging Klasik', 'Patty daging, keju cheddar, salad, tomato dan sos istimewa.'],
    zh: ['经典牛肉汉堡', '牛肉饼、切达芝士、生菜、番茄和特制酱。'],
  },
  b2: {
    ms: ['Burger Ayam Berganda', 'Dua kepingan ayam rangup, mayonis dan jeruk.'],
    zh: ['双层鸡肉汉堡', '两块香脆鸡排、蛋黄酱和酸黄瓜。'],
  },
  b3: {
    ms: ['Burger Ikan Sambal', 'Isi ikan bersalut tepung dengan sambal kurang pedas dan koleslo.'],
    zh: ['叁巴鱼柳汉堡', '酥炸鱼柳配微辣叁巴酱和凉拌卷心菜。'],
  },
  b4: {
    ms: ['Burger Daging Satay', 'Patty daging dengan kuah kacang satay dan timun.'],
    zh: ['沙爹牛肉汉堡', '牛肉饼配沙爹花生酱和黄瓜。'],
  },
  b5: {
    ms: ['Burger Cendawan Swiss', 'Patty daging, cendawan dan keju Swiss.'],
    zh: ['蘑菇瑞士芝士汉堡', '牛肉饼、蘑菇和瑞士芝士。'],
  },
  b6: {
    ms: ['Burger Sayur', 'Patty kacang kuda, salad dan mayonis bawang putih.'],
    zh: ['素食汉堡', '鹰嘴豆饼、生菜和蒜香蛋黄酱。'],
  },
  b7: {
    ms: ['Burger Ayam Berkeju', 'Ayam panggang dengan keju berganda.'],
    zh: ['芝士鸡肉汉堡', '烤鸡配双层芝士。'],
  },
  b8: {
    ms: ['Burger Daging Rendang', 'Patty daging dengan sos rendang pedas.'],
    zh: ['仁当牛肉汉堡', '牛肉饼配香辣仁当酱。'],
  },
  b9: {
    ms: ['Burger Ayam BBQ', 'Ayam panggang, sos BBQ dan cincin bawang.'],
    zh: ['烧烤鸡肉汉堡', '烤鸡、烧烤酱和洋葱圈。'],
  },
  b10: {
    ms: ['Burger Mini', 'Patty daging kecil dan sos tomato. Saiz sesuai untuk kanak-kanak.'],
    zh: ['迷你汉堡', '小牛肉饼配番茄酱，适合儿童的分量。'],
  },
  c1: {
    ms: ['Ayam Goreng 2 ketul', 'Dua ketul ayam goreng rangup.'],
    zh: ['炸鸡 2 块', '两块香脆炸鸡。'],
  },
  c2: {
    ms: ['Kepak Pedas 6 ketul', 'Enam kepak ayam bersalut sos pedas.'],
    zh: ['香辣鸡翅 6 只', '六只裹上香辣酱汁的鸡翅。'],
  },
  c3: {
    ms: ['Nuget 9 ketul', 'Sembilan nuget dengan sos cili atau BBQ.'],
    zh: ['鸡块 9 块', '九块鸡块，配辣椒酱或烧烤酱。'],
  },
  c4: {
    ms: ['Nasi Ayam Mangkuk', 'Jalur ayam di atas nasi wangi dengan sambal.'],
    zh: ['鸡肉饭碗', '香饭配鸡肉条和叁巴酱。'],
  },
  s1: {
    ms: ['Kentang Goreng', 'Kentang goreng keemasan, sedikit masin.'],
    zh: ['薯条', '金黄薯条，微咸。'],
  },
  s2: {
    ms: ['Kentang Kerinting', 'Kentang goreng kerinting berperisa.'],
    zh: ['卷卷薯条', '调味卷卷薯条。'],
  },
  s3: {
    ms: ['Koleslo', 'Kobis dan lobak merah berkrim.'],
    zh: ['凉拌卷心菜', '奶香卷心菜胡萝卜沙拉。'],
  },
  s4: {
    ms: ['Jagung Cawan', 'Jagung manis dengan mentega.'],
    zh: ['杯装玉米', '黄油甜玉米。'],
  },
  d1: {
    ms: ['Milo Ais', 'Minuman coklat malt sejuk.'],
    zh: ['冰美禄', '冰镇巧克力麦芽饮品。'],
  },
  d2: {
    ms: ['Teh Tarik', 'Teh susu tarik, panas atau sejuk.'],
    zh: ['拉茶', '拉奶茶，可选热或冰。'],
  },
  d3: {
    ms: ['Teh Lemon Ais', 'Teh hitam dengan lemon.'],
    zh: ['冰柠檬茶', '红茶配柠檬。'],
  },
  d4: {
    ms: ['Air Mineral', 'Botol 500 ml.'],
    zh: ['矿泉水', '500 毫升瓶装。'],
  },
  e1: {
    ms: ['Sundae Coklat', 'Aiskrim lembut dengan sos coklat.'],
    zh: ['巧克力圣代', '软雪糕配巧克力酱。'],
  },
  e2: {
    ms: ['Pai Epal', 'Pai epal panas dalam kulit rangup.'],
    zh: ['苹果派', '酥皮热苹果派。'],
  },
  e3: {
    ms: ['Cendol Float', 'Aiskrim gula melaka dengan cendol.'],
    zh: ['煎蕊雪糕', '椰糖软雪糕配煎蕊。'],
  },
};

// Returns t(key, vars) for one language. Missing text falls back to English.
export function makeT(lang) {
  return (key, vars = {}) => {
    const entry = TEXT[key];
    if (!entry) return key;
    const text = entry[lang] ?? entry.en;
    if (typeof text === 'function') return text(vars);
    return text.replace(/\{(\w+)\}/g, (_, name) => vars[name] ?? '');
  };
}

export const itemName = (item, lang) => ITEM_TEXT[item.id]?.[lang]?.[0] ?? item.name;
export const itemDesc = (item, lang) => ITEM_TEXT[item.id]?.[lang]?.[1] ?? item.desc;
export const categoryName = (cat, lang) => CATEGORY_NAMES[cat.id]?.[lang] ?? cat.name;
