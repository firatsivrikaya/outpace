export const TURKISH_REFUSALS: [RegExp, string][] = [
  [/^You held (.+) on that day, so you can't sell (.+)$/, 'O gün elinizde $1 olduğu için $2 satamazsınız'],
  [/^That would leave too little (.+) for what you sold on (.+)$/, 'Bunu yaparsanız $2 tarihli satışınıza yetecek kadar $1 kalmaz'],
  [/^A date has to be between (.+) and today$/, 'Tarih $1 ile bugün arasında olmalı'],
  [/^(.+) isn't a currency Outpace has rates for$/, 'Outpace’te $1 kuru yok'],
  [/^A deposit can run for ten years at most$/, 'Mevduatın vadesi en fazla on yıl olabilir'],
  [/^That entry no longer exists\. Reload the page to see the list as it is now\.$/, 'Bu kayıt artık yok. Listenin güncel hâlini görmek için sayfayı yenileyin.'],
  [/^A limit is between 1 and 100$/, 'Sınır 1 ile 100 arasında olmalı'],
  [/^A target is a class and a share between 0 and 100$/, 'Her hedef için bir sınıf ve 0 ile 100 arasında bir oran gerekir'],
  [/^Targets must add up to 100$/, 'Hedeflerin toplamı 100 olmalı'],
  [/^A balance is zero or more$/, 'Bakiye sıfırın altında olamaz'],
  [/^A price is above zero$/, 'Fiyat sıfırdan büyük olmalı'],
  [/^Only funds and cash take a balance$/, 'Yalnızca fon ve nakit için bakiye girilebilir'],
  [/^Cash and deposits have no price to set$/, 'Nakit ve mevduat için fiyat girilemez'],
  [/^Those do not look like Alpaca keys\. Copy both from your Alpaca account\.$/, 'Bunlar Alpaca anahtarına benzemiyor. İkisini de Alpaca hesabınızdan kopyalayın.'],
  [/^Alpaca did not accept those keys\. Copy both again and paste them here\.$/, 'Alpaca bu anahtarları kabul etmedi. İkisini de yeniden kopyalayıp buraya yapıştırın.'],
  [/^Alpaca could not be reached\. Try again in a minute\.$/, 'Alpaca’ya ulaşılamadı. Bir dakika sonra yeniden deneyin.'],
];

export function refusal(message: string) {
  if (document.documentElement.lang !== 'tr') {
    return message.replace(/'/g, '’');
  }
  const known = TURKISH_REFUSALS.find(([english]) => english.test(message));
  return known ? message.replace(known[0], known[1]) : message;
}
