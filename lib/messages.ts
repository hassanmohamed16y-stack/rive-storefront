/**
 * Messages the customer can see in Arabic or English. The storefront is Arabic and right-to-left
 * (`<html lang="ar" dir="rtl">`), so Arabic is the default; English is used when the page language is
 * English. A message never contains a server text, a token, a phone number or an id.
 */
export interface Message {
  ar: string;
  en: string;
}

/** The page language: "en" only when the document says so; anything else (or no document) is Arabic. */
export function currentLanguage(): "ar" | "en" {
  if (typeof document === "undefined") return "ar";
  return document.documentElement.lang?.toLowerCase().startsWith("en") ? "en" : "ar";
}

export function pickMessage(message: Message, language: "ar" | "en" = currentLanguage()): string {
  return message[language];
}

export const MESSAGES = {
  phoneRequired: {
    ar: "أدخلي رقم الهاتف المرتبط بالطلب لتتبعه.",
    en: "Enter the phone number linked to the order to track it.",
  },
  phoneInvalid: {
    ar: "من فضلك أدخلي رقم موبايل مصري صحيح.",
    en: "Please enter a valid Egyptian mobile number.",
  },
  idempotencyConflict: {
    ar: "تعذر إرسال الطلب لأن بياناته اختلفت عن طلب سابق بدأتِه بنفس المحاولة. قد يكون الطلب السابق قد وصلنا فعلًا، لذلك تأكدي من حالته من صفحة تتبع الطلب قبل إنشاء طلب جديد.",
    en: "The order could not be sent because its details differ from an earlier attempt of yours. That earlier order may have reached us, so check its status on the order tracking page before placing a new one.",
  },
  conflictGeneric: {
    ar: "تعذر تنفيذ العملية لأن حالة الطلب تغيّرت. حدّثي الصفحة وحاولي مرة أخرى.",
    en: "The action could not be completed because the order changed. Reload the page and try again.",
  },
  secureIdUnavailable: {
    ar: "متصفحك لا يدعم إنشاء معرّف آمن للطلب، فلم نرسله. استخدمي متصفحًا حديثًا وصفحة آمنة (HTTPS) وحاولي مرة أخرى.",
    en: "Your browser cannot create a secure order identifier, so the order was not sent. Use an up-to-date browser on a secure (HTTPS) page and try again.",
  },
  paymentRedirectRejected: {
    ar: "رابط الدفع الذي وصلنا غير موثوق، فلم نفتحه. لم يتم سحب أي مبلغ. تواصلي معنا لإكمال الطلب.",
    en: "The payment link we received is not trusted, so it was not opened. No money was taken. Contact us to complete the order.",
  },
} satisfies Record<string, Message>;
