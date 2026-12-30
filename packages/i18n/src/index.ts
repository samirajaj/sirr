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
  meta: { title: string; description: string };
  faq: { title: string; items: readonly { question: string; answer: string }[] };
  nav: { modes: string; development: string; security: string; source: string; language: string; theme: string; skip: string; home: string };
  hero: { badge: string; first: string; second: string; description: string; primary: string; secondary: string; note: string };
  modes: { eyebrow: string; title: string; intro: string; planned: string; ephemeral: PageCopy; managed: PageCopy };
  principles: { title: string; items: readonly { title: string; text: string }[] };
  progress: { eyebrow: string; title: string; text: string; now: string; next: string; later: string; current: string; nextTitle: string; laterTitle: string; project: string };
  health: { title: string; text: string; button: string; idle: string; checking: string; online: string; offline: string; caution: string };
  footer: { text: string; license: string; copyright: string };
  pages: Record<Section, PageCopy>;
}

const en: Dictionary = {
  meta: { title: 'Sirr | Open-source, self-hosted messaging', description: 'Explore Sirr, an open-source messaging project in Arabic and English. Temporary rooms and private conversations with an administrator are in development.' },
  nav: { modes: 'Conversations', development: 'Development', security: 'Security', source: 'GitHub', language: 'العربية', theme: 'Dark mode', skip: 'Skip to content', home: 'Home' },
  hero: { badge: 'In development', first: 'Temporary and private', second: 'conversations, with ease.', description: 'Sirr is an open-source messaging project you can host yourself. We’re building temporary rooms for groups and private conversations with an administrator.', primary: 'Explore conversations', secondary: 'Track progress', note: 'Messaging is not available in this preview.' },
  faq: { title: 'FAQs', items: [
    { question: 'What is Sirr?', answer: 'Sirr is an open-source messaging project designed for self-hosting. Its public preview is available in English and Arabic.' },
    { question: 'Can I send messages with Sirr today?', answer: 'No. You can explore the public website, check the API status and run the mobile starter. Messaging and end-to-end encryption are still under review.' },
    { question: 'How long will a temporary conversation last?', answer: 'The planned rooms will close at a time set by the owner or when the owner ends the room. They are designed to keep no lasting message history. Recipients can still save their own copies.' },
    { question: 'Who will receive messages in a managed conversation?', answer: 'The administrator will be the other participant. Each provisioned user will have a separate conversation with that administrator.' },
    { question: 'Is there an Android or iOS download?', answer: 'There is a React Native starter in the source repository. No signed mobile release is available yet.' },
  ] },
  modes: {
    eyebrow: 'Conversations', title: 'Two ways to talk', intro: 'A group room that expires, or a conversation you can return to.', planned: 'Planned',
    ephemeral: { title: 'Temporary rooms', intro: 'Private group text rooms, shared by invitation, without a permanent account.', points: ['Text only, with a lifetime you choose', 'A separate owner capability to end the room', 'No durable history, offline delivery or replay'] },
    managed: { title: 'Managed conversations', intro: 'Each account will have one private conversation with the administrator.', points: ['Accounts created by the administrator', 'Text, direct voice recording and private media', 'Encrypted history, subject to a reviewed key design'] },
  },
  principles: { title: 'Control is part of the design.', items: [
    { title: 'Your infrastructure', text: 'Run a portable backend, database and private storage. No mandatory BaaS or paid service.' },
    { title: 'Both languages, from day one', text: 'Arabic and English are built into the foundation, including right-to-left layouts.' },
    { title: 'Clear promises', text: 'We publish decisions and limitations. A privacy goal is never presented as a tested capability.' },
  ] },
  progress: { eyebrow: 'Built in the open', title: 'Where the project stands', text: 'The bilingual site and mobile starter are available for review. The messaging protocol and device recovery process still need independent review.', now: 'Now', next: 'Next', later: 'Then', current: 'Web and mobile previews', nextTitle: 'Device and protocol review', laterTitle: 'Temporary and managed messaging', project: 'See the development board' },
  health: { title: 'Is the backend running?', text: 'Check this instance’s public liveness endpoint. Nothing is sent except a health request.', button: 'Check backend', idle: 'Not checked', checking: 'Checking…', online: 'Backend reachable', offline: 'Backend unavailable', caution: 'A successful check confirms API liveness only. It does not validate encryption, storage or authentication.' },
  footer: { text: 'Open-source messaging in development.', license: 'AGPL v3', copyright: 'Sirr · An independent open-source project' },
  pages: {
    features: { title: 'Planned features', intro: 'The messaging features below are planned. This foundation preview does not send, encrypt or store conversations.', points: ['Temporary invitation-only text rooms with explicit expiry and owner termination.', 'Persistent administrator-to-user conversations with direct voice and private attachments.', 'Arabic/English interfaces and a portable, self-hostable deployment.'] },
    security: { title: 'Security starts with honest boundaries.', intro: 'Sirr has no released secure messaging capability yet. End-to-end encryption is a design target, not a completed or audited feature.', points: ['Protocol selection, key authentication, device enrollment and recovery are still under review.', 'Recipients can copy content. A compromised device or a host serving malicious client code can undermine privacy.', 'Do not publish private vulnerability details in issues. Read SECURITY.md in the repository for the current reporting posture.'] },
    privacy: { title: 'Privacy, described plainly.', intro: 'This preview has no chat, registration, analytics or third-party font requests. The color theme preference is stored locally in your browser.', points: ['The optional health check contacts this instance’s configured backend; its operator can observe connection metadata.', 'Temporary rooms are intended to avoid durable content storage. The implementation and operating-system boundaries still need validation.', 'Managed conversations will retain content and make the administrator’s role as recipient explicit. A complete retention policy is still being specified.'] },
    'self-hosting': { title: 'Built to run on your infrastructure.', intro: 'The repository now contains a web/API foundation and local Docker definitions. Production deployment is not qualified yet.', points: ['Start with the repository’s local development guide and use synthetic data.', 'Public endpoints are runtime configuration; credentials belong only in private server configuration.', 'TLS, authentication, isolation and backup/restore qualification remain release gates.'] },
    download: { title: 'App releases will appear here.', intro: 'There is no Android, iOS or installable messaging release yet. Developers can run the web preview and React Native starter from source.', points: ['Android is planned after the web MVP, with signed APKs and checksums on GitHub Releases.', 'iOS distribution is subject to signing and feasibility decisions.', 'Follow the public development board for actual progress; no release date is promised.'] },
    terms: { title: 'Service terms are not published yet.', intro: 'Sirr is currently development software, not an operating public messaging service.', points: ['The repository contains the project’s existing AGPL v3 license.', 'An operator must publish appropriate service, privacy and retention information before inviting users to a deployed service.', 'The current documentation describes requirements and limitations; it is not evidence of a security audit.'] },
  },
};

const ar: Dictionary = {
  meta: { title: 'سرّ | مشروع مراسلة مفتوح المصدر للاستضافة الذاتية', description: 'تعرّف على سرّ، مشروع مراسلة بالعربية والإنجليزية يمكنك استضافته بنفسك. نطوّر غرفًا جماعية مؤقتة ومحادثات خاصة مع مسؤول الخدمة.' },
  nav: { modes: 'المحادثات', development: 'التطوير', security: 'الأمان', source: 'GitHub', language: 'English', theme: 'المظهر الداكن', skip: 'انتقل إلى المحتوى', home: 'الرئيسية' },
  hero: { badge: 'قيد التطوير', first: 'محادثات آمنة ومؤقتة', second: 'بسهولة وخصوصية.', description: 'سرّ مشروع مراسلة مفتوح المصدر يمكنك استضافته بنفسك. نطوّر غرفًا مؤقتة للمجموعات ومحادثات خاصة مع مسؤول الخدمة.', primary: 'استكشف المحادثات', secondary: 'تابع التطوير', note: 'المراسلة غير متاحة في هذه المعاينة.' },
  faq: { title: 'أسئلة شائعة', items: [
    { question: 'ما هو سرّ؟', answer: 'سرّ مشروع مراسلة مفتوح المصدر مصمّم للاستضافة الذاتية. يمكنك تصفّح الموقع التعريفي بالعربية والإنجليزية.' },
    { question: 'هل يمكنني إرسال رسائل عبر سرّ الآن؟', answer: 'لا. يمكنك استكشاف الموقع وفحص حالة الخادم وتشغيل النسخة الأولية للموبايل. ما زالت المراسلة والتشفير بين الأطراف قيد المراجعة.' },
    { question: 'كم تدوم المحادثة المؤقتة؟', answer: 'في التصميم المخطط له، تُغلق الغرفة عند انتهاء المدة التي يحددها المالك أو عندما ينهيها بنفسه. صُممت الغرف دون سجل رسائل دائم، وقد يحتفظ المشاركون بنسخهم الخاصة.' },
    { question: 'من يتلقى رسائلي في المحادثة المُدارة؟', answer: 'سيكون مسؤول الخدمة هو الطرف الآخر في المحادثة. لكل مستخدم ينشئ له المسؤول حسابًا محادثة منفصلة معه.' },
    { question: 'هل يمكن تحميل التطبيق على Android أو iOS؟', answer: 'تتوفر شيفرة أولية للتطبيق باستخدام React Native في مستودع المشروع. لا يوجد إصدار موقّع للتثبيت حتى الآن.' },
  ] },
  modes: {
    eyebrow: 'المحادثات', title: 'طريقتان للمحادثة', intro: 'غرفة جماعية تنتهي في موعدها، أو محادثة خاصة يمكنك العودة إليها.', planned: 'قيد التخطيط',
    ephemeral: { title: 'غرف مؤقتة', intro: 'غرف نصية جماعية خاصة، تشاركها بدعوة، دون حساب دائم.', points: ['نصوص فقط، ولمدة تختارها', 'صلاحية منفصلة للمالك لإنهاء الغرفة', 'لا سجل دائم، ولا تسليم للرسائل أثناء غيابك'] },
    managed: { title: 'محادثات مُدارة', intro: 'ستكون لكل مستخدم محادثة خاصة واحدة مع مسؤول الخدمة.', points: ['حسابات ينشئها المدير حصراً', 'نصوص وتسجيل صوتي مباشر ووسائط خاصة', 'سجل مشفّر بعد مراجعة آلية إدارة المفاتيح'] },
  },
  principles: { title: 'التحكّم جزء من التصميم.', items: [
    { title: 'استضف سرّ بنفسك', text: 'شغّل الخادم وقاعدة البيانات والتخزين الخاص على بنيتك التحتية دون اشتراك مدفوع إلزامي.' },
    { title: 'لغتان من البداية', text: 'العربية والإنجليزية ضمن الأساس، بما فيه اتجاه العرض من اليمين إلى اليسار.' },
    { title: 'وعود واضحة', text: 'ننشر القرارات والحدود. لا نقدّم هدفاً للخصوصية على أنه ميزة مختبرة.' },
  ] },
  progress: { eyebrow: 'نبنيه بشكل مفتوح', title: 'أين وصلنا؟', text: 'يمكنك تجربة الموقع وتطبيق الموبايل الأولي. ما زال بروتوكول المراسلة واسترجاع الوصول على الأجهزة بحاجة إلى مراجعة مستقلة.', now: 'الآن', next: 'التالي', later: 'لاحقاً', current: 'معاينة الويب والموبايل', nextTitle: 'مراجعة البروتوكول والأجهزة', laterTitle: 'المراسلة المؤقتة والدائمة', project: 'تابع لوحة التطوير' },
  health: { title: 'هل الخادم يعمل؟', text: 'تحقّق من استجابة خادم هذه النسخة بإرسال طلب فحص واحد.', button: 'افحص الخادم', idle: 'لم يُفحص بعد', checking: 'جارٍ الفحص…', online: 'الخادم متاح', offline: 'الخادم غير متاح', caution: 'نجاح الفحص يؤكد استجابة API فقط، ولا يثبت أمان التشفير أو التخزين أو المصادقة.' },
  footer: { text: 'مشروع مراسلة مفتوح المصدر قيد التطوير.', license: 'AGPL v3', copyright: 'سرّ · مشروع مستقل مفتوح المصدر' },
  pages: {
    features: { title: 'المزايا المخطط لها', intro: 'المزايا التالية مخططة. هذه المعاينة لا ترسل المحادثات أو تشفّرها أو تخزّنها.', points: ['غرف نصية مؤقتة بدعوات، مع انتهاء مدة وصلاحية إنهاء منفصلة للمالك.', 'محادثات دائمة بين المدير والمستخدم، مع تسجيل صوتي مباشر ومرفقات خاصة.', 'واجهات عربية وإنجليزية ونشر قابل للنقل والاستضافة الذاتية.'] },
    security: { title: 'الأمان يبدأ بحدود واضحة.', intro: 'لا توجد ميزة مراسلة آمنة مُصدرة في سرّ حتى الآن. التشفير بين الأطراف هدف تصميم، ولم يكتمل أو يُدقّق بعد.', points: ['اختيار البروتوكول وتوثيق المفاتيح وإضافة الأجهزة والاسترجاع ما زالت قيد المراجعة.', 'يمكن للمستلم نسخ المحتوى. الجهاز المخترق أو المضيف الذي يقدّم كوداً خبيثاً قد يقوّض الخصوصية.', 'لا تنشر تفاصيل ثغرات خاصة ضمن Issues. راجع SECURITY.md في المستودع لمعرفة وضع الإبلاغ الحالي.'] },
    privacy: { title: 'الخصوصية بلغة مباشرة.', intro: 'لا تحتوي هذه المعاينة محادثات أو تسجيل حسابات أو تحليلات أو طلبات خطوط خارجية. يُحفظ تفضيل ألوان الواجهة محلياً في متصفحك.', points: ['فحص الصحة الاختياري يتصل بالخادم المضبوط لهذه النسخة؛ يستطيع مشغّلها ملاحظة بيانات الاتصال الوصفية.', 'هدف الغرف المؤقتة عدم حفظ المحتوى دائماً. ما زال تنفيذ ذلك وحدود نظام التشغيل بحاجة إلى التحقق.', 'ستحتفظ المحادثات الدائمة بالمحتوى، وتوضّح أن المدير هو المستلم. سياسة الاحتفاظ الكاملة ما زالت قيد التحديد.'] },
    'self-hosting': { title: 'استضف سرّ على خادمك.', intro: 'يتضمن المستودع الآن أساس ويب وAPI وتعريفات Docker محلية. النشر الإنتاجي لم يُؤهّل بعد.', points: ['ابدأ بدليل التطوير المحلي في المستودع واستخدم بيانات تجريبية.', 'عناوين الاتصال العامة تُضبط عند التشغيل، وتبقى بيانات الاعتماد في إعدادات خادم خاصة.', 'ما زالت TLS والمصادقة والعزل والتحقق من النسخ والاستعادة شروطاً للإطلاق.'] },
    download: { title: 'ستظهر إصدارات التطبيقات هنا.', intro: 'لا يوجد إصدار مراسلة جاهز لـAndroid أو iOS أو للتثبيت حتى الآن. يمكن للمطوّرين تشغيل الموقع وتطبيق React Native الأولي من الشيفرة المصدرية.', points: ['Android مخطط بعد نسخة الويب الأولى، مع APK موقّع وبصمات تحقق عبر GitHub Releases.', 'توزيع iOS مرتبط بقرارات التوقيع والجدوى.', 'تابع لوحة التطوير لمعرفة التقدم الفعلي؛ لا يوجد موعد إصدار مُلتزم به.'] },
    terms: { title: 'شروط الخدمة لم تُنشر بعد.', intro: 'سرّ حالياً برمجيات قيد التطوير، وليس خدمة مراسلة عامة قيد التشغيل.', points: ['يحتوي المستودع رخصة المشروع الحالية AGPL v3.', 'ينشر المشغّل معلومات الخدمة والخصوصية والاحتفاظ المناسبة قبل دعوة المستخدمين إلى خدمة منشورة.', 'الوثائق الحالية تصف المتطلبات والحدود، ولا تثبت إجراء تدقيق أمني.'] },
  },
};

export function getDictionary(locale: Locale): Dictionary { return locale === 'ar' ? ar : en; }
