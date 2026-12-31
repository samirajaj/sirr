export { accountCopy } from './accounts.js';
export { roomErrors } from './rooms.js';
export { managedDisclosure } from './managed.js';

export const locales = ['en', 'ar'] as const;
export type Locale = typeof locales[number];
export const sections = ['features', 'security', 'privacy', 'self-hosting', 'download', 'terms'] as const;
export type Section = typeof sections[number];
export const isLocale = (value: string): value is Locale => locales.some(locale => locale === value);
export const isSection = (value: string): value is Section => sections.some(section => section === value);
export const direction = (locale: Locale) => locale === 'ar' ? 'rtl' : 'ltr';

interface PageCopy { title: string; intro: string; points: readonly string[] }
export interface Dictionary {
  name: string;
  meta: { title: string; description: string };
  faq: { title: string; items: readonly { question: string; answer: string }[] };
  nav: { modes: string; android: string; privacy: string; faq: string; source: string; language: string; theme: string; skip: string; home: string };
  hero: { shareAlt: string; first: string; second: string; description: string; primary: string; secondary: string; note: string };
  example: { caption: string; room: string; people: string; remaining: string; expires: string; messages: readonly { from: string; text: string }[] };
  modes: { title: string; ephemeral: string; group: string; managed: string; individual: string; more: string };
  android: { title: string; status: string; action: string };
  developer: { title: string; text: string; guide: string; hosting: string; checks: string };
  health: { title: string; text: string; button: string; idle: string; checking: string; online: string; offline: string;
    ready: string; unconfigured: string; unavailable: string; unknown: string; caution: string };
  footer: { product: string; project: string; legal: string; text: string; license: string; links: Record<Section, string> };
  pages: Record<Section, PageCopy>;
}

const en: Dictionary = {
  name: 'sirr',
  meta: {
    title: 'sirr | Private conversations on your terms',
    description: 'Explore how sirr will let you invite a group into a temporary room, choose when it closes and keep ongoing conversations separate.',
  },
  nav: {
    modes: 'How it works', android: 'Android', privacy: 'Privacy', faq: 'FAQ', source: 'GitHub',
    language: 'العربية', theme: 'Dark mode', skip: 'Skip to content', home: 'Home',
  },
  hero: {
    shareAlt: 'sirr · Temporary and private conversations, with ease. Open-source messaging in development.',
    first: 'You decide when', second: 'the chat ends.',
    description: 'Set a time for your room to close and invite each guest with a private link. You can end the conversation early, too.',
    primary: 'How it works', secondary: 'Android app',
    note: 'Try private messaging by invitation. Temporary rooms require a shared local network.',
  },
  example: {
    caption: 'A preview of a temporary room', room: 'Book club', people: '3 members',
    remaining: '18 min left', expires: 'Room closes at 5:00 PM',
    messages: [
      { from: 'Maya', text: 'Where are we meeting?' },
      { from: 'You', text: 'In the library garden at five.' },
      { from: 'Adam', text: 'I’ll bring the books.' },
    ],
  },
  modes: {
    title: 'What happens after you leave?',
    ephemeral: 'A room for the moment',
    group: 'On the same Wi-Fi? Invite up to seven guests with individual links. When the host leaves, the room closes and there’s no history to reopen.',
    managed: 'A conversation you can return to',
    individual: 'For ongoing support, each person gets a separate conversation with the service administrator. Both can return to their shared history.',
    more: 'Compare the two conversations',
  },
  android: {
    title: 'sirr for Android',
    status: 'The first Android release is in development. The signed app and its release notes will be available on GitHub.',
    action: 'View releases on GitHub',
  },
  developer: {
    title: 'Build with us',
    text: 'The source is open. Explore how rooms work, review the design decisions or run the site on your own server.',
    guide: 'Read the setup guide', hosting: 'Self-hosting', checks: 'Check your server',
  },
  faq: { title: 'Frequently asked questions', items: [
    { question: 'Can I use sirr today?', answer: 'If you have a test account, sign in to exchange text and short voice messages with the administrator. The Android app is still in development.' },
    { question: 'Do guests need an account?', answer: 'Guests need an invitation link and a private way to return a reply code. Hosting a room or messaging the administrator requires a test account.' },
    { question: 'What happens when a room closes?', answer: 'The room will stop accepting messages and its history won’t be available to reopen. Anyone in the room can still keep a copy of what they saw.' },
    { question: 'Who will read my one-to-one messages?', answer: 'The service administrator is the other person in this conversation. Other users will each have a separate conversation with that administrator.' },
    { question: 'Can I run sirr on my own server?', answer: 'You can run this website and its server locally from the public repository. Hosting a live messaging service will require further testing and security review.' },
  ] },
  health: {
    title: 'Server connection', text: 'Check the API and its connection to PostgreSQL.',
    button: 'Check connection', idle: 'Ready to check', checking: 'Checking…', online: 'Server reachable', offline: 'Server unavailable',
    ready: 'Database connected', unconfigured: 'Database not configured', unavailable: 'Database unavailable',
    unknown: 'Database check unavailable',
    caution: 'This checks connectivity only. It does not read messages or verify a conversation.',
  },
  footer: {
    product: 'Product', project: 'Developers', legal: 'Policies', text: 'Open-source messaging', license: 'AGPL v3',
    links: { features: 'Conversations', security: 'Security', privacy: 'Privacy', 'self-hosting': 'Self-hosting', download: 'Android', terms: 'Terms' },
  },
  pages: {
    features: {
      title: 'How conversations work',
      intro: 'Choose a temporary room to coordinate with a group, or an ongoing conversation to stay in touch with the person running the service. The one-to-one text trial is available by invitation.',
      points: [
        'The host sets a closing time and creates a link for each guest. Everyone must be on the same local network with direct connections allowed.',
        'The host’s browser forwards live text to the other guests. Late arrivals cannot see earlier messages. Closing the host tab ends the room.',
        'An ongoing conversation is between one account holder and the service administrator. Send text and short voice notes and return to your history in the same browser.',
      ],
    },
    security: {
      title: 'Security and its limits',
      intro: 'The browser signs and encrypts one-to-one messages. This trial still needs independent security review. Use test data only.',
      points: [
        'Compare the full verification code with the other person in a trusted call before you send a message. Stop if the codes differ.',
        'Participants can copy or record messages. Anyone with access to an unlocked device may be able to read them.',
        'Use the private reporting instructions in the security policy to report a vulnerability. Keep sensitive details out of public issues.',
      ],
    },
    privacy: {
      title: 'What stays after a conversation?',
      intro: 'Text and voice messaging with the administrator is available by invitation. Use a test username and a unique password.',
      points: [
        'The account service stores usernames, password hashes, public passkey data and account events. It uses a secure session cookie. Test records stay in the development database until the operator removes them.',
        'Room invitations and reply codes can reveal local network details. Messages pass through the host’s browser. Closing the room clears the page, but participants can keep copies.',
        'The service stores encrypted text and voice messages, public keys, sender IDs and timestamps until operator removal. Your browser keeps a device key. Clearing browser data or replacing the device may permanently cut off earlier history.',
        'This site uses local fonts and no analytics. Your display preference stays in your browser. An optional connection check on the self-hosting page contacts the configured server.',
      ],
    },
    'self-hosting': {
      title: 'Run the website yourself',
      intro: 'The repository contains the public website and a small API. You can run both locally today while the messaging service is being developed.',
      points: [
        'Start with the setup guide and use test data. The local build binds to the loopback interface.',
        'Set the public website and API origins when starting the services. Keep credentials on the server.',
        'Before hosting private conversations, the project needs independent security review and tested backup and recovery procedures.',
      ],
    },
    download: {
      title: 'sirr for Android',
      intro: 'The Android app is in development. There is no APK available to install yet.',
      points: [
        'The first signed Android package will be published on the project’s GitHub Releases page.',
        'Each release will include a version number, a summary of changes and a checksum to verify the downloaded file.',
        'Use the official releases page to find the latest version. Avoid installers shared by third parties.',
      ],
    },
    terms: {
      title: 'Using this website',
      intro: 'Only the administrator can issue test accounts. Use test data and keep your credentials private. Keep sensitive information out of messages and recordings.',
      points: [
        'The source code is published under the GNU Affero General Public License v3.',
        'Service terms and retention periods will be published before messaging opens to users.',
        'If you plan to run a separate instance, you will be responsible for telling your users who operates it and how their information is handled.',
      ],
    },
  },
};

const ar: Dictionary = {
  name: 'سرّ',
  meta: {
    title: 'سرّ | محادثات خاصة تحدّد أنت مدّتها',
    description: 'تعرّف على فكرة سرّ. ادعُ مجموعتك إلى غرفة مؤقتة وحدّد موعد إغلاقها، أو تابع حوارًا خاصًا مع مسؤول الخدمة.',
  },
  nav: {
    modes: 'كيف يعمل؟', android: 'أندرويد', privacy: 'الخصوصية', faq: 'أسئلة شائعة', source: 'GitHub',
    language: 'English', theme: 'المظهر الداكن', skip: 'انتقل إلى المحتوى', home: 'الرئيسية',
  },
  hero: {
    shareAlt: 'سرّ · محادثات آمنة ومؤقتة بسهولة وخصوصية. مشروع مراسلة مفتوح المصدر قيد التطوير.',
    first: 'أنت تحدّد متى', second: 'تنتهي المحادثة.',
    description: 'حدّد موعد إغلاق الغرفة وأرسل لكل ضيف رابطًا خاصًا. يمكنك إنهاء المحادثة للجميع قبل الموعد أيضًا.',
    primary: 'كيف يعمل سرّ؟', secondary: 'تطبيق أندرويد',
    note: 'المراسلة الفردية متاحة بدعوة. تتطلّب الغرف المؤقتة شبكة محلية مشتركة.',
  },
  example: {
    caption: 'تصوّر لغرفة مؤقتة', room: 'نادي القراءة', people: '٣ مشاركين',
    remaining: 'تبقّت ١٨ دقيقة', expires: 'تُغلق الغرفة الساعة الخامسة',
    messages: [
      { from: 'مايا', text: 'أين نلتقي اليوم؟' },
      { from: 'أنت', text: 'في حديقة المكتبة عند الخامسة.' },
      { from: 'آدم', text: 'سأحضر الكتب معي.' },
    ],
  },
  modes: {
    title: 'ماذا يحدث بعد انتهاء الحديث؟',
    ephemeral: 'غرفة لوقت محدّد',
    group: 'تتصلون بشبكة واي فاي واحدة؟ ادعُ حتى سبعة ضيوف، لكل منهم رابط خاص. تُغلق الغرفة عند خروج المضيف ولا يبقى سجلّ للعودة إليه.',
    managed: 'حوار يمكنك متابعته لاحقًا',
    individual: 'عندما تحتاج إلى متابعة طلب مع مسؤول الخدمة، يمكنكما العودة إلى سجلّ محادثتكما الخاصة وإكمال الحديث من حيث توقّفتما.',
    more: 'تعرّف على الفرق بين المحادثتين',
  },
  android: {
    title: 'سرّ لأندرويد',
    status: 'نعمل على الإصدار الأول من التطبيق. سننشر النسخة الموقّعة وتفاصيل الإصدار على GitHub.',
    action: 'تصفّح الإصدارات على GitHub',
  },
  developer: {
    title: 'شارك في تطوير سرّ',
    text: 'الشيفرة مفتوحة المصدر. اطّلع على تصميم الغرف، وناقش القرارات التقنية، أو شغّل الموقع على خادمك.',
    guide: 'اقرأ دليل التشغيل', hosting: 'الاستضافة الذاتية', checks: 'فحص اتصال الخادم',
  },
  faq: { title: 'أسئلة شائعة', items: [
    { question: 'هل يمكنني استخدام سرّ الآن؟', answer: 'إذا كان لديك حساب تجريبي، سجّل الدخول لتبادل الرسائل النصية والتسجيلات الصوتية القصيرة مع المسؤول. تطبيق أندرويد قيد التطوير.' },
    { question: 'هل يحتاج الضيوف إلى حساب؟', answer: 'يحتاج الضيف إلى رابط دعوة ووسيلة خاصة لإرسال رمز الرد إلى المضيف. تحتاج إلى حساب تجريبي لاستضافة غرفة أو مراسلة المسؤول.' },
    { question: 'ماذا يحدث للرسائل عند إغلاق الغرفة؟', answer: 'سيتوقّف تبادل الرسائل، ولن تتمكّن من فتح سجلّ الغرفة مجددًا. قد يحتفظ المشاركون بنسخ من الرسائل التي اطّلعوا عليها.' },
    { question: 'من يقرأ رسائلي في المحادثة الفردية؟', answer: 'مسؤول الخدمة هو الطرف الآخر في هذه المحادثة. لكل مستخدم محادثة منفصلة معه.' },
    { question: 'هل يمكنني تشغيل سرّ على خادمي؟', answer: 'يمكنك تشغيل الموقع وخادمه محليًا من الشيفرة المنشورة. نحتاج إلى مزيد من الاختبارات والمراجعة الأمنية قبل إتاحة استضافة خدمة المراسلة.' },
  ] },
  health: {
    title: 'الاتصال بالخادم', text: 'تحقّق من استجابة الخادم واتصاله بقاعدة بيانات PostgreSQL.',
    button: 'افحص الاتصال', idle: 'جاهز للفحص', checking: 'جارٍ الفحص…', online: 'الخادم متاح', offline: 'تعذّر الاتصال بالخادم',
    ready: 'قاعدة البيانات متصلة', unconfigured: 'لم تُضبط قاعدة البيانات بعد', unavailable: 'تعذّر الاتصال بقاعدة البيانات',
    unknown: 'تعذّر فحص قاعدة البيانات',
    caution: 'يقتصر الفحص على الاتصال. لا يقرأ الرسائل ولا يتحقّق من المحادثات.',
  },
  footer: {
    product: 'المنتج', project: 'للمطوّرين', legal: 'السياسات', text: 'مشروع مراسلة مفتوح المصدر', license: 'AGPL v3',
    links: { features: 'المحادثات', security: 'الأمان', privacy: 'الخصوصية', 'self-hosting': 'الاستضافة الذاتية', download: 'أندرويد', terms: 'شروط الاستخدام' },
  },
  pages: {
    features: {
      title: 'كيف تعمل المحادثات؟',
      intro: 'غرفة مؤقتة للتنسيق مع مجموعة، أو محادثة فردية لمتابعة حوار مع مسؤول الخدمة. تجربة المراسلة الفردية متاحة بدعوة.',
      points: [
        'يحدّد المضيف موعد الإغلاق وينشئ رابطًا مستقلًا لكل ضيف. يتطلّب الاتصال شبكة محلية واحدة تسمح لأجهزتها بالتواصل المباشر.',
        'يمرّر متصفّح المضيف الرسائل إلى الضيوف. لا يرى الضيف الرسائل السابقة لانضمامه، وتنتهي الغرفة بإغلاق المضيف للصفحة.',
        'تجمع المحادثة الفردية صاحب الحساب بمسؤول الخدمة. يمكنك إرسال نصوص وتسجيلات صوتية قصيرة والعودة إلى السجلّ من المتصفّح نفسه.',
      ],
    },
    security: {
      title: 'أمان المحادثات وحدوده',
      intro: 'يوقّع المتصفّح الرسائل الفردية ويشفّرها قبل الإرسال. ما زالت التجربة بحاجة إلى مراجعة أمنية مستقلة. استخدم بيانات وهمية فقط.',
      points: [
        'قارن رمز التحقّق كاملًا مع الطرف الآخر عبر مكالمة موثوقة قبل الإرسال. توقّف إذا اختلف الرمزان.',
        'يمكن للمشاركين نسخ الرسائل أو تصويرها. وقد يطّلع عليها أي شخص يستطيع فتح جهازك.',
        'للإبلاغ عن ثغرة، اتّبع تعليمات الإبلاغ الخاص في سياسة الأمان. تجنّب نشر التفاصيل الحساسة في النقاشات العامة.',
      ],
    },
    privacy: {
      title: 'ماذا يبقى من المحادثة؟',
      intro: 'تجربة الرسائل النصية والصوتية مع المسؤول متاحة بدعوة. استخدم اسمًا تجريبيًا وكلمة مرور فريدة.',
      points: [
        'تحتفظ الخدمة بأسماء المستخدمين وبصمات كلمات المرور والبيانات العامة لمفاتيح المرور وسجلّ إجراءات الحسابات. تستخدم ملف تعريف ارتباط آمنًا للجلسة. تبقى بيانات الاختبار في قاعدة التطوير إلى أن يحذفها المشغّل.',
        'قد تكشف الدعوات ورموز الرد معلومات عن الشبكة المحلية. تمرّ الرسائل عبر متصفّح المضيف وتُمسح من الصفحة عند إغلاق الغرفة. يمكن للمشاركين الاحتفاظ بنسخ منها.',
        'تُحفظ الرسائل النصية والصوتية المشفّرة والمفاتيح العامة ومعرّفات المرسلين وأوقات الإرسال حتى يحذفها المشغّل. يحتفظ المتصفّح بمفتاح الجهاز. قد تفقد الوصول إلى السجلّ نهائيًا إذا مسحت بيانات المتصفّح أو استبدلت الجهاز.',
        'يحمّل الموقع الخطوط محليًا ولا يستخدم أدوات تحليل الزيارات. يحفظ المتصفّح تفضيلات العرض على جهازك. يتّصل الفحص الاختياري في صفحة الاستضافة الذاتية بالخادم الذي حدّده المشغّل.',
      ],
    },
    'self-hosting': {
      title: 'شغّل الموقع على خادمك',
      intro: 'يتضمّن المستودع الموقع التعريفي وواجهة برمجية بسيطة. يمكنك تشغيلهما محليًا الآن بينما نعمل على خدمة المراسلة.',
      points: [
        'ابدأ بدليل التشغيل واستخدم بيانات تجريبية. تقتصر الاتصالات في الإعداد المحلي على جهازك.',
        'اضبط عنوانَي الموقع والواجهة البرمجية عند تشغيل الخدمتين، واحفظ بيانات الاعتماد على الخادم.',
        'تتطلّب استضافة المحادثات الخاصة مراجعة أمنية مستقلة واختبارات للنسخ الاحتياطي واستعادة البيانات.',
      ],
    },
    download: {
      title: 'سرّ لأندرويد',
      intro: 'نعمل على تطوير التطبيق. لا تتوفر حاليًا نسخة جاهزة للتثبيت.',
      points: [
        'سننشر أول ملف تثبيت موقّع بصيغة APK على صفحة إصدارات المشروع في GitHub.',
        'سيتضمّن كل إصدار رقم النسخة وملخّص التغييرات وبصمة للتحقّق من سلامة الملف بعد تنزيله.',
        'استخدم صفحة الإصدارات الرسمية للوصول إلى أحدث نسخة، وتجنّب ملفات التثبيت من مصادر أخرى.',
      ],
    },
    terms: {
      title: 'شروط استخدام الموقع',
      intro: 'يُنشئ المسؤول وحده حسابات التجربة. استخدم بيانات وهمية وحافظ على سرية بيانات الدخول. اقتصر على رسائل تجريبية يمكنك الاستغناء عنها.',
      points: [
        'ننشر الشيفرة المصدرية بموجب رخصة GNU Affero General Public License بالإصدار الثالث.',
        'سننشر شروط الخدمة ومدد الاحتفاظ بالبيانات قبل فتح باب المراسلة.',
        'إذا شغّلت نسخة مستقلة، تقع عليك مسؤولية تعريف المستخدمين بمشغّل الخدمة وتوضيح كيفية التعامل مع بياناتهم.',
      ],
    },
  },
};

export function getDictionary(locale: Locale): Dictionary { return locale === 'ar' ? ar : en; }
