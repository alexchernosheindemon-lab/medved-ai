// Choose the task independently of the persistent globe button.
const program=/(?:^|[^\p{L}])(?:код(?:а|ом)?|скрипт\p{L}*|программ(?:у|а|ы|ку)|функци[юяи]|питон[ае]?|пайтон[ае]?|python3?|javascript|typescript|html|css|code|script)(?!\p{L})/iu;
const create=/^(?:пожалуйста[, ]+)?(?:пришли|отправь|скинь|дай|покажи|напиши|придумай|сочини|создай|сделай|сгенерируй|предложи|составь|объясни|переведи|перефразируй|реши|исправь|доработай|перепиши|продолжи|упрости|добавь|помоги|write|translate|summarize|explain|generate|fix|create)(?:\s|$)/i;
const directWeb=/найди\s+(?:мне\s+)?(?:в интернете|источники|ссылк)|поищи|загугли|в интернете|поиск в сети|с источниками|официальн\S* сайт|документаци[яию]|ссылк[ауи]|search (?:online|the web)/i;
const noWeb=/без (?:поиска|интернета)|не (?:ищи|гугли|используй (?:интернет|поиск))|without (?:web|search)/i;
export function intent(text){
  const q=text.trim();
  const coding=program.test(q)&&!/(?:промо|почтовый |телефонный |пин[ -]?)код|код (?:страны|города|доступа|подтверждения|товара)/i.test(q);
  const local=noWeb.test(q)||/^(?:привет|здравствуй(?:те)?|спасибо|пока|как дела|да|нет|ок|продолжай|hi|hello)[!?. ]*$/i.test(q);
  const online=!local&&(directWeb.test(q)||(/^найди\s/i.test(q)&&!/^найди (?:ошиб|сумм|значени|решени|корни|площадь)/i.test(q)));
  const creative=create.test(q)||/^(?:расскажи анекдот|найди ошиб|найди корни)/i.test(q);
  const kind=coding&&!online&&(creative||/пример|для начинающ|код на |код для |ошибк|прост(?:ой|ую)|л[её]гк/i.test(q))?'code':creative?'compose':'answer';
  return {local,online,kind};
}
export function instructions(kind){
  if(kind==='code')return 'Ты помогаешь программировать. Если просят простой пример без конкретной задачи, сам выбери короткую понятную задачу и сразу дай запускаемый код. Если язык не указан, используй язык из беседы или Python 3. Оформи код отдельным блоком Markdown с названием языка, сохрани отступы. Для новичка покажи пример результата и кратко объясни запуск. Учитывай условия пользователя. Не заявляй о запуске кода, если не запускал его.';
  if(kind==='web')return 'Отвечай на вопрос из поля question. Для фактов используй только webEvidence из текущего сообщения. Сверяй имена, даты и числа с текстом конкретного источника. Не подставляй дату публикации вместо даты события. Указывай номера [1], [2] только у подтверждённых утверждений. Если есть только заголовок, не додумывай детали. Если оснований недостаточно, скажи об этом.';
  if(kind==='offline')return 'Источники недоступны. Ответь по общим знаниям, без имитации веб-поиска, ссылок и номеров источников. Не угадывай свежие сведения.';
  if(kind==='compose')return 'Выполни просьбу сразу. Если условия допускают несколько простых вариантов, выбери один и укажи своё предположение.';
  return '';
}

// Check explicit calendar dates in Russian against retrieved text, not page URLs.
export function datesIn(text){
  const months='января февраля марта апреля мая июня июля августа сентября октября ноября декабря'.split(' ');
  const dates=new Set();
  for(const [,day,month,year] of text.toLowerCase().matchAll(/(?:^|\D)(\d{1,2})\s+([а-яё]+)\s+(\d{4})(?!\d)/gu)){
    const n=months.indexOf(month)+1;
    if(n)dates.add([year,n,+day].join('-'));
  }
  for(const [,year,m,d] of text.matchAll(/\b(\d{4})-(\d\d)-(\d\d)/g))dates.add([year,+m,+d].join('-'));
  for(const [,d,m,year] of text.matchAll(/\b(\d\d)\.(\d\d)\.(\d{4})\b/g))dates.add([year,+m,+d].join('-'));
  return dates;
}

// Last resort for an unconstrained first lesson only. Never replace a concrete assignment.
export function starterExample(q){
  const words=q.toLowerCase().match(/[\p{L}\d]+/gu)||[];
  if(!words.some(w=>/^(питон[ае]?|пайтон[ае]?|python3?)$/i.test(w)))return '';
  if(!words.every(w=>/^(?:пришли|дай|покажи|напиши|сделай|скинь|пожалуйста|мне|самый|очень|любой|л[её]гкий|простой|код|пример|кода|скрипт|на|для|начинающих|новичка|питон[ае]?|пайтон[ае]?|python3?|3)$/.test(w)))return '';
  return ['Попробуй сложить два числа в Python 3.', '', '```python', 'a = 7', 'b = 5', 'print(a + b)', '```', '', 'Запусти код — получишь **12**. Измени числа в первых двух строках и запусти ещё раз.'].join('\n');
}
