export const TURKISH_REFUSALS: [RegExp, string][] = [
  [/^You held (.+) on that day, so you can't sell (.+)$/, 'O gün elinizde $1 vardı, $2 satamazsınız'],
  [/^That would leave too little (.+) for what you sold on (.+)$/, '$2 tarihli satışınız için yeterli $1 kalmaz'],
  [/^A date has to be between (.+) and today$/, 'Tarih $1 ile bugün arasında olmalı'],
  [/^(.+) isn't a currency Outpace has rates for$/, 'Outpace’in $1 için kuru yok'],
  [/^A deposit can run for ten years at most$/, 'Mevduat en çok on yıl sürebilir'],
  [/^That entry no longer exists$/, 'Bu kayıt artık yok'],
  [/^A limit is between 1 and 100$/, 'Sınır 1 ile 100 arasında olmalı'],
  [/^A target is a class and a share between 0 and 100$/, 'Hedef, bir sınıf ve 0 ile 100 arasında bir pay olmalı'],
  [/^Targets must add up to 100$/, 'Hedeflerin toplamı 100 olmalı'],
  [/^A balance is zero or more$/, 'Bakiye sıfır veya daha fazla olmalı'],
  [/^A price is above zero$/, 'Fiyat sıfırdan büyük olmalı'],
  [/^Only funds and cash take a balance$/, 'Bakiye yalnızca fon ve nakit için girilir'],
  [/^Cash and deposits have no price to set$/, 'Nakit ve mevduatın ayarlanacak fiyatı yok'],
  [/^Those do not look like Alpaca keys$/, 'Bunlar Alpaca anahtarına benzemiyor'],
  [/^Alpaca did not accept those keys$/, 'Alpaca bu anahtarları kabul etmedi'],
  [/^Alpaca could not be reached$/, 'Alpaca’ya ulaşılamadı'],
];

export function refusal(message: string) {
  if (document.documentElement.lang !== 'tr') {
    return message;
  }
  const known = TURKISH_REFUSALS.find(([english]) => english.test(message));
  return known ? message.replace(known[0], known[1]) : message;
}
