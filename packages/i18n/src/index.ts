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
  meta: { title: 'Sirr — Private conversations, on your terms', description: 'An open-source, self-hostable messaging project. Temporary text rooms and administrator conversations, with Arabic and English from the beginning.' },
  nav: { modes: 'Two ways to talk', development: 'Development', security: 'Security', source: 'GitHub', language: 'العربية', theme: 'Change color theme', skip: 'Skip to content', home: 'Home' },
  hero: { badge: 'Open source · Foundation preview', first: 'Private conversations.', second: 'On your terms.', description: 'Sirr is building a quieter space for conversations: temporary rooms when a moment should pass, and lasting conversations when a relationship should continue. Self-hostable, and yours to run.', primary: 'Explore the vision', secondary: 'Follow the project', note: 'Messaging is not available yet. This preview is our first working foundation.' },
  modes: {
    eyebrow: 'A deliberate choice', title: 'Two modes. Two different lifetimes.', intro: 'Choose how long a conversation belongs in your life. Each mode has its own boundaries.', planned: 'Planned',
    ephemeral: { title: 'A conversation for the moment', intro: 'Private group text rooms, shared by invitation, without a permanent account.', points: ['Text only, with a lifetime you choose', 'A separate owner capability to end the room', 'No durable history, offline delivery or replay'] },
    managed: { title: 'A conversation that can continue', intro: 'One private conversation between each provisioned user and the administrator, who is the disclosed recipient.', points: ['Accounts created by the administrator', 'Text, direct voice recording and private media', 'Encrypted history, subject to a reviewed key design'] },
  },
  principles: { title: 'Control is part of the design.', items: [
    { title: 'Your infrastructure', text: 'Run a portable backend, database and private storage. No mandatory BaaS or paid service.' },
    { title: 'Both languages, from day one', text: 'Arabic and English are built into the foundation, including right-to-left layouts.' },
    { title: 'Clear promises', text: 'We publish decisions and limitations. A privacy goal is never presented as a tested capability.' },
  ] },
  progress: { eyebrow: 'Built in the open', title: 'A small step you can actually run.', text: 'The public web foundation and a minimal backend are taking shape. Secure messaging comes after its protocol and key decisions are reviewed.', now: 'Now', next: 'Next', later: 'Then', current: 'Bilingual web + backend health', nextTitle: 'Threat model + key lifecycle', laterTitle: 'Temporary and managed messaging', project: 'See the development board' },
  health: { title: 'Is the backend running?', text: 'Check this instance’s public liveness endpoint. Nothing is sent except a health request.', button: 'Check backend', idle: 'Not checked', checking: 'Checking…', online: 'Backend reachable', offline: 'Backend unavailable', caution: 'A successful check confirms API liveness only. It does not validate encryption, storage or authentication.' },
  footer: { text: 'A little more ownership. A little less noise.', license: 'AGPL v3', copyright: 'Sirr · An independent open-source project' },
  pages: {
    features: { title: 'A focused messaging vision', intro: 'The messaging features below are planned. This foundation preview does not send, encrypt or store conversations.', points: ['Temporary invitation-only text rooms with explicit expiry and owner termination.', 'Persistent administrator-to-user conversations with direct voice and private attachments.', 'Arabic/English interfaces and a portable, self-hostable deployment.'] },
    security: { title: 'Security starts with honest boundaries.', intro: 'Sirr has no released secure messaging capability yet. End-to-end encryption is a design target, not a completed or audited feature.', points: ['Protocol selection, key authentication, device enrollment and recovery are still under review.', 'Recipients can copy content. A compromised device or a host serving malicious client code can undermine privacy.', 'Do not publish private vulnerability details in issues. Read SECURITY.md in the repository for the current reporting posture.'] },
    privacy: { title: 'Privacy, described plainly.', intro: 'This preview has no chat, registration, analytics or third-party font requests. The color theme preference is stored locally in your browser.', points: ['The optional health check contacts this instance’s configured backend; its operator can observe connection metadata.', 'Temporary rooms are intended to avoid durable content storage. The implementation and operating-system boundaries still need validation.', 'Managed conversations will retain content and make the administrator’s role as recipient explicit. A complete retention policy is still being specified.'] },
    'self-hosting': { title: 'Built to run on your infrastructure.', intro: 'The repository now contains a web/API foundation and local Docker definitions. Production deployment is not qualified yet.', points: ['Start with the repository’s local development guide and use synthetic data.', 'Public endpoints are runtime configuration; credentials belong only in private server configuration.', 'TLS, authentication, isolation and backup/restore qualification remain release gates.'] },
    download: { title: 'App releases will appear here.', intro: 'There is no Android, iOS or installable messaging release yet. The current deliverable is the local web/API foundation.', points: ['Android is planned after the web MVP, with signed APKs and checksums on GitHub Releases.', 'iOS distribution is subject to signing and feasibility decisions.', 'Follow the public development board for actual progress; no release date is promised.'] },
    terms: { title: 'Service terms are not published yet.', intro: 'Sirr is currently development software, not an operating public messaging service.', points: ['The repository contains the project’s existing AGPL v3 license.', 'An operator must publish appropriate service, privacy and retention information before inviting users to a deployed service.', 'The current documentation describes requirements and limitations; it is not evidence of a security audit.'] },
  },
};

const ar: Dictionary = {
  meta: { title: 'سرّ — مساحة للحديث، بشروطك', description: 'مشروع مراسلة مفتوح المصدر وقابل للاستضافة الذاتية. غرف نصية مؤقتة ومحادثات مع المدير، بالعربية والإنجليزية من البداية.' },
  nav: { modes: 'طريقتان للحديث', development: 'التطوير', security: 'الأمان', source: 'GitHub', language: 'English', theme: 'تغيير ألوان الواجهة', skip: 'انتقل إلى المحتوى', home: 'الرئيسية' },
  hero: { badge: 'مفتوح المصدر · معاينة الأساس', first: 'مساحة للحديث.', second: 'بشروطك.', description: 'نبني في سرّ مساحة أهدأ للمحادثات: غرفاً مؤقتة للحظات العابرة، ومحادثات دائمة للعلاقات المستمرة. تستضيفها بنفسك، وتملك قرار تشغيلها.', primary: 'تعرّف على الرؤية', secondary: 'تابع المشروع', note: 'المراسلة غير متاحة بعد. هذه المعاينة هي أول أساس قابل للتشغيل.' },
  modes: {
    eyebrow: 'اختيار مقصود', title: 'مساران. وعُمران مختلفان للمحادثة.', intro: 'لكل نوع من المحادثات غرضه وحدوده وطريقة التعامل مع بقائه.', planned: 'قيد التخطيط',
    ephemeral: { title: 'حديث للحظة', intro: 'غرف نصية جماعية خاصة، تشاركها بدعوة، دون حساب دائم.', points: ['نصوص فقط، ولمدة تختارها', 'صلاحية منفصلة للمالك لإنهاء الغرفة', 'دون سجل دائم أو تسليم غير متصل أو إعادة عرض للتاريخ'] },
    managed: { title: 'حديث يمكن أن يستمر', intro: 'محادثة خاصة بين كل مستخدم مُنشأ مسبقاً والمدير، بوصفه المستلم المعلن.', points: ['حسابات ينشئها المدير حصراً', 'نصوص وتسجيل صوتي مباشر ووسائط خاصة', 'سجل مشفّر يخضع لتصميم مفاتيح مُراجع'] },
  },
  principles: { title: 'التحكّم جزء من التصميم.', items: [
    { title: 'على بنيتك أنت', text: 'خلفية وقاعدة بيانات وتخزين خاص قابلة للنقل. دون خدمة خلفية أو اشتراك مدفوع إلزامي.' },
    { title: 'لغتان من البداية', text: 'العربية والإنجليزية ضمن الأساس، بما فيه اتجاه العرض من اليمين إلى اليسار.' },
    { title: 'وعود واضحة', text: 'ننشر القرارات والحدود. لا نقدّم هدفاً للخصوصية على أنه ميزة مختبرة.' },
  ] },
  progress: { eyebrow: 'نبنيه بشكل مفتوح', title: 'خطوة صغيرة يمكنك تشغيلها فعلاً.', text: 'بدأ أساس الويب والخلفية بالظهور. تأتي المراسلة الآمنة بعد مراجعة بروتوكولها وقرارات المفاتيح.', now: 'الآن', next: 'التالي', later: 'لاحقاً', current: 'واجهة بلغتين وفحص صحة الخلفية', nextTitle: 'نموذج التهديد ودورة حياة المفاتيح', laterTitle: 'المراسلة المؤقتة والدائمة', project: 'تابع لوحة التطوير' },
  health: { title: 'هل الخلفية تعمل؟', text: 'اختبر نقطة فحص الصحة العامة لهذه النسخة. لا يُرسل سوى طلب فحص الصحة.', button: 'افحص الخلفية', idle: 'لم تُفحص بعد', checking: 'جارٍ الفحص…', online: 'الخلفية متاحة', offline: 'الخلفية غير متاحة', caution: 'نجاح الفحص يؤكد استجابة API فقط، ولا يثبت أمان التشفير أو التخزين أو المصادقة.' },
  footer: { text: 'ملكية أكثر. وضجيج أقل.', license: 'AGPL v3', copyright: 'سرّ · مشروع مستقل مفتوح المصدر' },
  pages: {
    features: { title: 'رؤية مركّزة للمراسلة', intro: 'المزايا التالية مخططة. معاينة الأساس لا ترسل المحادثات أو تشفّرها أو تخزّنها.', points: ['غرف نصية مؤقتة بدعوات، مع انتهاء مدة وصلاحية إنهاء منفصلة للمالك.', 'محادثات دائمة بين المدير والمستخدم، مع تسجيل صوتي مباشر ومرفقات خاصة.', 'واجهات عربية وإنجليزية ونشر قابل للنقل والاستضافة الذاتية.'] },
    security: { title: 'الأمان يبدأ بحدود واضحة.', intro: 'لا توجد ميزة مراسلة آمنة مُصدرة في سرّ حتى الآن. التشفير بين الأطراف هدف تصميم، ولم يكتمل أو يُدقّق بعد.', points: ['اختيار البروتوكول وتوثيق المفاتيح وإضافة الأجهزة والاسترجاع ما زالت قيد المراجعة.', 'يمكن للمستلم نسخ المحتوى. الجهاز المخترق أو المضيف الذي يقدّم كوداً خبيثاً قد يقوّض الخصوصية.', 'لا تنشر تفاصيل ثغرات خاصة ضمن Issues. راجع SECURITY.md في المستودع لمعرفة وضع الإبلاغ الحالي.'] },
    privacy: { title: 'الخصوصية بلغة مباشرة.', intro: 'لا تحتوي هذه المعاينة محادثات أو تسجيل حسابات أو تحليلات أو طلبات خطوط خارجية. يُحفظ تفضيل ألوان الواجهة محلياً في متصفحك.', points: ['فحص الصحة الاختياري يتصل بالخلفية المضبوطة لهذه النسخة؛ يستطيع مشغّلها ملاحظة بيانات الاتصال الوصفية.', 'هدف الغرف المؤقتة عدم حفظ المحتوى دائماً. ما زال تنفيذ ذلك وحدود نظام التشغيل بحاجة إلى التحقق.', 'ستحتفظ المحادثات الدائمة بالمحتوى، وتوضّح أن المدير هو المستلم. سياسة الاحتفاظ الكاملة ما زالت قيد التحديد.'] },
    'self-hosting': { title: 'ليعمل على بنيتك أنت.', intro: 'يتضمن المستودع الآن أساس ويب وAPI وتعريفات Docker محلية. النشر الإنتاجي لم يُؤهّل بعد.', points: ['ابدأ بدليل التطوير المحلي في المستودع واستخدم بيانات تجريبية.', 'عناوين الاتصال العامة تُضبط عند التشغيل، وتبقى بيانات الاعتماد في إعدادات خادم خاصة.', 'ما زالت TLS والمصادقة والعزل والتحقق من النسخ والاستعادة شروطاً للإطلاق.'] },
    download: { title: 'ستظهر إصدارات التطبيقات هنا.', intro: 'لا يوجد إصدار مراسلة جاهز لـAndroid أو iOS أو للتثبيت حتى الآن. المتاح حالياً أساس ويب وAPI محلي.', points: ['Android مخطط بعد نسخة الويب الأولى، مع APK موقّع وبصمات تحقق عبر GitHub Releases.', 'توزيع iOS مرتبط بقرارات التوقيع والجدوى.', 'تابع لوحة التطوير لمعرفة التقدم الفعلي؛ لا يوجد موعد إصدار مُلتزم به.'] },
    terms: { title: 'شروط الخدمة لم تُنشر بعد.', intro: 'سرّ حالياً برمجيات قيد التطوير، وليس خدمة مراسلة عامة قيد التشغيل.', points: ['يحتوي المستودع رخصة المشروع الحالية AGPL v3.', 'ينشر المشغّل معلومات الخدمة والخصوصية والاحتفاظ المناسبة قبل دعوة المستخدمين إلى خدمة منشورة.', 'الوثائق الحالية تصف المتطلبات والحدود، ولا تثبت إجراء تدقيق أمني.'] },
  },
};

export function getDictionary(locale: Locale): Dictionary { return locale === 'ar' ? ar : en; }
