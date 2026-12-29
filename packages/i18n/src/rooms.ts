export const roomErrors = {
  en: {
    DENIED: 'Verify your code or check your invitation and try again.',
    INVALID: 'Check the address or choose a lifetime between 5 minutes and 24 hours.',
    ENDED: 'This room has ended or is unavailable.',
    LIMITED: 'A room or verification limit was reached. Try again later.',
    UNAVAILABLE: 'We could not send the verification email. Please try again later.',
  },
  ar: {
    DENIED: 'تحقّق من الرمز أو الدعوة وحاول مجددًا.',
    INVALID: 'راجع العنوان أو اختر مدة بين 5 دقائق و24 ساعة.',
    ENDED: 'انتهت الغرفة أو لم تعد متاحة.',
    LIMITED: 'بلغت حدّ الغرف أو محاولات التحقّق. حاول لاحقًا.',
    UNAVAILABLE: 'تعذّر إرسال رسالة التحقّق. حاول لاحقًا.',
  },
} as const;
