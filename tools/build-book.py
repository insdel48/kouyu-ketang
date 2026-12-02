# 生成 data/book.json：课文按广州版《英语口语》一年级上册（2026 年在用版本），文字以教习网逐句中英对照为准，
# 故事里谁说哪句按课本扫描页核对。课文里的数字写成英文单词，便于孩子读、也便于打分。
import json
N = 'Narrator'
def L(*rows):  # (who, en, cn)
    return [{'who': w, 'en': e, 'cn': c} for w, e, c in rows]
def lesson(id, title, *rows): return {'id': id, 'title': title, 'lines': L(*rows)}
def W(en, cn, pic, ex, excn): return {'en': en, 'cn': cn, 'pic': pic, 'ex': ex, 'exCn': excn}

cast = {
  'Narrator': {'narrator': True, 'label': '一起读', 'icon': '📖', 'color': '#ffe9a8', 'voice': 'teacher'},
  'Teacher': {'narrator': True, 'label': '老师', 'icon': '📖', 'color': '#ffe9a8', 'voice': 'teacher'},
  'Kids': {'narrator': True, 'label': '大家', 'icon': '🧒', 'color': '#d7f0c8', 'voice': 'girl'},
  'Andy': {'icon': '🐒', 'color': '#ffd9a8', 'voice': 'boy'},
  'Koto': {'icon': '🦘', 'color': '#f5d5b8', 'voice': 'boy2'},
  'Amy': {'icon': '🐰', 'color': '#ffd1e3', 'voice': 'girl'},
  'Bobby': {'icon': '🐘', 'color': '#cfe0f5', 'voice': 'bigboy'},
  'Mr Leo': {'icon': '🦁', 'color': '#ffe08a', 'voice': 'man'},
  'Miss Gao': {'icon': '👩‍🏫', 'color': '#e5d4ff', 'voice': 'teacher'},
  'Zhou Yongxian': {'icon': '👦', 'color': '#c9ecf5', 'voice': 'boy2'},
  'Julia': {'icon': '👧', 'color': '#ffd1e3', 'voice': 'girl'},
  'Chen Jiamin': {'icon': '👧', 'color': '#f9e0c7', 'voice': 'girl2'},
  'Girl': {'label': '女孩', 'icon': '👧', 'color': '#ffd1e3', 'voice': 'girl'},
  'Boy': {'label': '男孩', 'icon': '👦', 'color': '#c9ecf5', 'voice': 'boy2'},
  'Monkey': {'label': '猴子', 'icon': '🐵', 'color': '#ffd9a8', 'voice': 'boy'},
  'Bird': {'label': '小鸟', 'icon': '🐦', 'color': '#cfe0f5', 'voice': 'girl2'},
  'Fish': {'label': '小鱼', 'icon': '🐟', 'color': '#c9ecf5', 'voice': 'boy2'},
  'Elephant': {'label': '大象', 'icon': '🐘', 'color': '#dfe3ea', 'voice': 'bigboy'},
  'Rabbit': {'label': '兔子', 'icon': '🐇', 'color': '#ffd1e3', 'voice': 'girl'},
}

units = []
units.append({'id': 'u1', 'no': 'Unit 1', 'title': "Hello, I'm Andy", 'cn': '你好，我是安迪', 'lessons': [
  lesson('u1-sing', "Let's sing · Hi, hello",
    (N, 'Hi, hello.', '嗨，你好。'), (N, "What's your name?", '你叫什么名字？'), (N, 'My name is Andy.', '我的名字叫安迪。')),
  lesson('u1-chant', "Let's chant",
    (N, 'Hello, Ben.', '你好，本。'), (N, 'Hello, Sue.', '你好，休。'), (N, 'Hello, Jim.', '你好，吉姆。'), (N, 'How are you?', '你好吗？'),
    (N, 'Superb!', '好极了！'), (N, 'Good!', '很好！'), (N, 'OK!', '过得去！'), (N, 'Great!', '非常好！')),
  lesson('u1-play', "Let's play",
    ('Mr Leo', 'Bobby.', '波比。'), ('Bobby', 'Here, Mr Leo.', '我在这，狮子老师。'),
    ('Miss Gao', 'Zhou Yongxian.', '周永先。'), ('Zhou Yongxian', 'Here, Miss Gao.', '我在这，高老师。')),
  lesson('u1-try', "Let's try",
    ('Julia', 'Hello, my name is Julia.', '你好，我的名字叫茱莉亚。'), ('Chen Jiamin', 'Hi, my name is Chen Jiamin.', '嗨，我的名字叫陈嘉敏。')),
  lesson('u1-story', 'Story time',
    ('Andy', 'Hi, my name is Andy.', '嗨，我的名字叫安迪。'), ('Andy', "What's your name?", '你叫什么名字？'),
    ('Koto', "I'm Koto.", '我叫库图。'), ('Bobby', "I'm Bobby.", '我是波比。'), ('Amy', 'My name is Amy.', '我的名字叫艾米。'),
    ('Mr Leo', "Good morning. I'm Mr Leo.", '早上好，我是狮子老师。'), ('Kids', 'Good morning, Mr Leo.', '早上好，狮子老师。')),
  lesson('u1-box', "Andy's box",
    ('Andy', "What's your name?", '你叫什么名字？'), ('Girl', 'My name is Zhang Xiaoling.', '我的名字叫张晓玲。'), ('Boy', 'Good morning.', '早上好。')),
], 'words': []})

units.append({'id': 'u2', 'no': 'Unit 2', 'title': 'I have a new bag', 'cn': '我有一个新书包', 'lessons': [
  lesson('u2-sing', "Let's sing · I have a new pencil",
    (N, 'I have a pencil.', '我有一支铅笔。'), (N, 'It is new.', '它是新的。'), (N, 'Here is my pencil.', '这是我的铅笔。')),
  lesson('u2-chant', "Let's chant",
    (N, "Who took the book from Andy's bag?", '谁从安迪的书包里拿了书？'), (N, "Amy took the book from Andy's bag.", '艾米从安迪的书包里拿了书。'),
    ('Amy', "Who? Me? Can't be!", '谁？我？不可能！'), (N, "Koto took the book from Andy's bag.", '库图从安迪的书包里拿了书。')),
  lesson('u2-move', "Let's move",
    ('Mr Leo', 'Show me your pencil-case.', '让我看看你的铅笔盒。'), ('Mr Leo', 'Show me your ruler.', '让我看看你的尺子。'),
    ('Mr Leo', 'Show me your eraser.', '让我看看你的橡皮。'), ('Mr Leo', 'Open your book.', '打开你的书本。'), ('Mr Leo', 'Close your book.', '合上你的书本。')),
  lesson('u2-play', "Let's play",
    ('Girl', 'I have a book.', '我有一本书。'), ('Girl', 'I have a book and a pencil.', '我有一本书和一支铅笔。'),
    ('Girl', 'I have a book, a pencil and an eraser.', '我有一本书、一支铅笔和一块橡皮。'),
    ('Girl', 'I have a book, a pencil, an eraser and a ruler.', '我有一本书、一支铅笔、一块橡皮和一把尺子。')),
  lesson('u2-story', 'Story time',
    ('Mr Leo', 'Show me something new.', '让我看看你们的新东西。'), ('Amy', 'I have a new pencil.', '我有一支新铅笔。'),
    ('Bobby', 'I have a new bag.', '我有一个新书包。'), ('Andy', 'I have a new pencil-case.', '我有一个新铅笔盒。'),
    ('Koto', 'Er... I have...', '呃……我有……'), ('Koto', 'I have a new tooth!', '我有一颗新牙！'), ('Kids', 'Me too!', '我也是！')),
], 'words': [
  W('pencil', '铅笔', '✏️', 'I have a pencil.', '我有一支铅笔。'),
  W('new', '新的', '✨', 'It is new.', '它是新的。'),
  W('book', '书', '📕', 'Open your book.', '打开你的书本。'),
  W('bag', '书包', '🎒', 'I have a new bag.', '我有一个新书包。'),
  W('ruler', '尺子', '📏', 'Show me your ruler.', '让我看看你的尺子。'),
  W('pencil-case', '铅笔盒', 'pics/pencil-case.svg', 'Show me your pencil-case.', '让我看看你的铅笔盒。'),
  W('eraser', '橡皮', 'pics/eraser.svg', 'Show me your eraser.', '让我看看你的橡皮。'),
  W('tooth', '牙齿', '🦷', 'I have a new tooth!', '我有一颗新牙！'),
]})

nums = [('one', '一', '1️⃣'), ('two', '二', '2️⃣'), ('three', '三', '3️⃣'), ('four', '四', '4️⃣'), ('five', '五', '5️⃣'),
        ('six', '六', '6️⃣'), ('seven', '七', '7️⃣'), ('eight', '八', '8️⃣'), ('nine', '九', '9️⃣'), ('ten', '十', '🔟')]
units.append({'id': 'u3', 'no': 'Unit 3', 'title': 'Count from one to ten', 'cn': '从一数到十', 'lessons': [
  lesson('u3-sing', "Let's sing · Ten little cats",
    (N, 'One little, two little, three little black cats.', '一只、两只、三只小黑猫。'),
    (N, 'Four little, five little, six little black cats.', '四只、五只、六只小黑猫。'),
    (N, 'Seven little, eight little, nine little black cats.', '七只、八只、九只小黑猫。'),
    (N, 'Ten little cats in a row!', '十只小猫排成了一排！'), (N, 'Meow!', '喵！')),
  lesson('u3-chant', "Let's chant",
    (N, 'One, two. Tie your shoe.', '一，二。系上你的鞋带。'), (N, 'Three, four. Close the door.', '三，四。把门关上。'),
    (N, 'Five, six. Pick up sticks.', '五，六。把小棍捡起来。'), (N, "Seven, eight. Don't be late.", '七，八。别迟到了。'),
    (N, 'Nine, ten. Start again.', '九，十。再从头开始。')),
  lesson('u3-play', "Let's play",
    ('Mr Leo', 'How many dogs do you have?', '你有多少只狗？'), ('Amy', 'I have three dogs.', '我有三只狗。'),
    (N, 'How many dogs?', '有多少只狗？'), (N, 'How many teddy bears?', '有多少只泰迪熊？'), (N, 'How many cats?', '有多少只猫？'), (N, 'How many dolls?', '有多少个玩具娃娃？')),
  lesson('u3-try', "Let's try",
    ('Boy', 'I have four pencils.', '我有四支铅笔。')),
  lesson('u3-make', "Let's make", ('Girl', "It's five.", '它是五。')),
  lesson('u3-story', 'Story time',
    ('Girl', 'Look, a pencil!', '看，一支铅笔！'), ('Boy', "It's my pencil. It's new.", '它是我的铅笔。它是新的。'),
    ('Girl', 'I have two new pencils.', '我有两支新铅笔。'), ('Boy', 'I have three new pencils.', '我有三支新铅笔。'),
    ('Monkey', 'One, two, three, four, five, six.', '一、二、三、四、五、六。'), ('Monkey', 'I have six new pencils.', '我有六支新铅笔。'),
    ('Girl', 'My pencil!', '我的铅笔！'), ('Boy', 'My pencils!', '我的铅笔！')),
], 'words': [W(e, c, p, f'I have {e} pencil{"" if e == "one" else "s"}.', f'我有{c}支铅笔。') for e, c, p in nums] + [
  W('dog', '狗', '🐶', 'I have a dog.', '我有一只狗。'),
  W('teddy bear', '泰迪熊', '🧸', 'I have a teddy bear.', '我有一只泰迪熊。'),
  W('cat', '猫', '🐱', 'I have a cat.', '我有一只猫。'),
  W('doll', '玩具娃娃', '🪆', 'I have a doll.', '我有一个玩具娃娃。'),
]})

units.append({'id': 'r1', 'no': 'Revision 1', 'title': 'Revision (I)', 'cn': '复习一', 'lessons': [
  lesson('r1-game', "Let's play",
    ('Girl', "What's your name?", '你叫什么名字？'), ('Boy', 'My name is Xiaoling.', '我的名字叫小玲。'),
    ('Koto', 'I have a new tooth.', '我有一颗新牙。'), ('Kids', 'Me too.', '我也是。'), ('Girl', 'I have three dolls.', '我有三个玩具娃娃。')),
], 'words': []})

colors = [('purple', '紫色', '🟣'), ('blue', '蓝色', '🔵'), ('green', '绿色', '🟢'), ('yellow', '黄色', '🟡'),
          ('orange', '橙色', '🟠'), ('red', '红色', '🔴'), ('pink', '粉红色', '🩷'), ('black', '黑色', '⚫')]
units.append({'id': 'u4', 'no': 'Unit 4', 'title': 'I like green', 'cn': '我喜欢绿色', 'lessons': [
  lesson('u4-sing', "Let's sing · Rainbow",
    (N, 'Rainbow purple, rainbow blue,', '彩虹紫，彩虹蓝，'), (N, 'Rainbow green and yellow too.', '彩虹绿又黄。'),
    (N, 'Rainbow orange, rainbow red,', '彩虹橙，彩虹红，'), (N, 'Rainbow smiling overhead.', '彩虹在我们上空微笑。')),
  lesson('u4-chant', "Let's chant",
    (N, 'I like pink.', '我喜欢粉色。'), (N, 'I like blue.', '我喜欢蓝色。'), (N, 'I like black.', '我喜欢黑色。'), (N, "It's cool.", '它真酷。')),
  lesson('u4-move', "Let's move",
    ('Mr Leo', 'Red up!', '举起红色旗子！'), ('Mr Leo', 'Yellow up!', '举起黄色旗子！'),
    ('Mr Leo', 'Red down!', '放下红色旗子！'), ('Mr Leo', 'Blue and yellow up!', '举起蓝色和黄色旗子！')),
  lesson('u4-try', "Let's try",
    ('Girl', 'Pick a number.', '选择一个数字。'), ('Boy', 'Number eight.', '数字八。'), ('Girl', 'What colour is it?', '它是什么颜色的？'),
    ('Boy', 'Green.', '绿色。'), ('Girl', 'Find another green card.', '找出另一张绿色的卡。'), ('Boy', 'Er... Number three.', '呃……数字三。'),
    ('Girl', "Oh, it's purple.", '噢，它是紫色的。'), ('Boy', 'Number nine.', '数字九。'), ('Girl', "Great! It's green.", '太棒了！它是绿色的。')),
  lesson('u4-story', 'Story time',
    ('Koto', 'Balloons! I like the balloons!', '气球！我喜欢这些气球！'), ('Andy', 'I like the green one.', '我喜欢绿色气球。'),
    ('Amy', 'I like the pink one.', '我喜欢粉色气球。'), ('Koto', 'I like the purple one.', '我喜欢紫色气球。'),
    ('Bobby', 'I like the yellow one.', '我喜欢黄色气球。'), ('Andy', 'I like the yellow one too. Give it to me.', '我也喜欢黄色气球。把它给我。'),
    ('Andy', 'Oh no! Help!', '哦，不！救命！'), ('Bobby', 'Are you OK?', '你还好吗？'), ('Andy', "I'm OK. Sorry, Bobby.", '我还行。抱歉，波比。')),
], 'words': [W(e, c, p, f'I like {e}.', f'我喜欢{c}。') for e, c, p in colors]})

units.append({'id': 'u5', 'no': 'Unit 5', 'title': "Here's my scooter", 'cn': '这是我的滑板车', 'lessons': [
  lesson('u5-sing', "Let's sing · Do you have...?",
    (N, 'Do you have a little plane?', '你有一架小飞机吗？'), (N, 'Little plane, little plane?', '小飞机，小飞机？'), (N, 'Yes, I do.', '是的，我有。'),
    (N, 'Do you have a little car?', '你有一辆小汽车吗？'), (N, 'Little car, little car?', '小汽车，小汽车？'), (N, "No, I don't.", '不，我没有。')),
  lesson('u5-chant', "Let's chant",
    (N, "Here's my puzzle.", '这是我的拼图。'), (N, "Here's my plane.", '这是我的飞机。'), (N, "Here's my doll.", '这是我的玩具娃娃。'),
    (N, "Here's my train.", '这是我的火车。'), (N, "Here's my scooter, in the rain.", '这是我的滑板车，淋着雨。')),
  lesson('u5-play', "Let's play",
    ('Boy', 'I have a train.', '我有一列火车。'), ('Boy', "It's red and green.", '它是红绿相间的。'), ('Boy', "It's new.", '它是新的。'),
    ('Boy', 'I like my train.', '我喜欢我的火车。'), ('Girl', 'I have a skipping rope.', '我有一根跳绳。'), ('Girl', "It's red.", '它是红色的。'),
    ('Girl', "It's new.", '它是新的。'), ('Girl', 'I like my skipping rope.', '我喜欢我的跳绳。')),
  lesson('u5-try', "Let's try",
    ('Girl', 'Andy, do you have a scooter?', '安迪，你有滑板车吗？'), ('Andy', 'Yes, I do.', '是的，我有。'),
    ('Girl', 'Do you have a plane?', '你有一架飞机吗？'), ('Andy', "No, I don't.", '不，我没有。'), (N, 'Three kids have scooters.', '三个孩子有滑板车。')),
  lesson('u5-story', 'Story time',
    ('Andy', 'I have a bag. Do you have a bag?', '我有一个书包。你有书包吗？'), ('Boy', 'Yes, I do.', '是的，我有。'),
    ('Andy', 'I have a cap. Do you have a cap?', '我有一顶帽子。你有帽子吗？'), ('Boy', 'Yes, I do.', '是的，我有。'),
    ('Andy', 'I have a watch. Do you have a watch?', '我有一只手表。你有手表吗？'), ('Boy', 'Yes, I do.', '是的，我有。'),
    ('Andy', 'I have a scooter. Do you have a scooter?', '我有一辆滑板车。你有滑板车吗？'), ('Boy', 'Yes, I do.', '是的，我有。'),
    ('Andy', 'Er...', '呃……'), ('Boy', 'Ha ha!', '哈哈！'),
    ('Andy', 'I have a tail! Do you have a tail?', '我有一条尾巴！你有尾巴吗？'), ('Boy', "No, I don't.", '不，我没有。')),
  lesson('u5-box', "Andy's box", ('Girl', 'Do you have a scooter?', '你有滑板车吗？'), ('Boy', "Yes, I do. / No, I don't.", '是的，我有。／不，我没有。')),
], 'words': [
  W('plane', '飞机', '✈️', "Here's my plane.", '这是我的飞机。'),
  W('car', '小汽车', '🚗', 'Do you have a car?', '你有小汽车吗？'),
  W('puzzle', '拼图', '🧩', "Here's my puzzle.", '这是我的拼图。'),
  W('train', '火车', '🚂', 'I have a train.', '我有一列火车。'),
  W('scooter', '滑板车', '🛴', "Here's my scooter.", '这是我的滑板车。'),
  W('skipping rope', '跳绳', 'pics/skipping-rope.svg', 'I have a skipping rope.', '我有一根跳绳。'),
  W('cap', '帽子', '🧢', 'I have a cap.', '我有一顶帽子。'),
  W('watch', '手表', '⌚', 'I have a watch.', '我有一只手表。'),
]})

units.append({'id': 'u6', 'no': 'Unit 6', 'title': 'I can jump', 'cn': '我会跳', 'lessons': [
  lesson('u6-chant', "Let's chant",
    (N, 'Lion! Lion! Go! Go! Go!', '狮子！狮子！加油！加油！加油！'), (N, 'Monkey! Monkey! Go! Go! Go!', '猴子！猴子！加油！加油！加油！'),
    (N, 'Rabbit! Rabbit! Go! Go! Go!', '兔子！兔子！加油！加油！加油！'), (N, 'Elephant! Elephant! Go! Go! Go!', '大象！大象！加油！加油！加油！'),
    (N, 'Kangaroo! Kangaroo! Go! Go! Go!', '袋鼠！袋鼠！加油！加油！加油！')),
  lesson('u6-sing', "Let's sing · Andy can swing",
    (N, 'Andy is a monkey.', '安迪是一只猴子。'), (N, 'Andy can swing.', '安迪会荡秋千。'), (N, 'Amy is a rabbit.', '艾米是一只兔子。'),
    (N, 'Amy can run.', '艾米能跑。'), (N, 'Bobby is an elephant.', '波比是一头大象。'), (N, 'Bobby can walk.', '波比能走。'),
    (N, 'Koto the kangaroo can jump far.', '袋鼠库图可以跳很远。')),
  lesson('u6-play', "Let's play",
    ('Mr Leo', 'Swim like a fish.', '像鱼一样游泳。'), ('Mr Leo', 'Fly like a bird.', '像鸟一样飞翔。'),
    ('Mr Leo', 'Jump like a kangaroo.', '像袋鼠一样跳。'), ('Mr Leo', 'Walk like an elephant.', '像大象那样走路。'),
    ('Mr Leo', 'Hop like a rabbit.', '像兔子一样单脚跳。'), ('Mr Leo', 'Swing like a monkey.', '像猴子一样荡秋千。')),
  lesson('u6-try', "Let's try",
    ('Girl', "I'm a rabbit. I can jump.", '我是一只兔子。我能跳。'), ('Boy', "I'm a bird. I can fly.", '我是一只鸟。我会飞。'),
    ('Boy', "I'm a fish. I can swim.", '我是一条鱼。我会游泳。'), ('Girl', "I'm a kangaroo. I can jump.", '我是一只袋鼠。我能跳。'),
    ('Boy', "I'm a lion. I can run.", '我是一头狮子。我能跑。')),
  lesson('u6-make', "Let's make", ('Andy', 'Look! I can draw Andy.', '看！我会画安迪。')),
  lesson('u6-story', 'Story time',
    ('Monkey', 'A river!', '一条河！'), ('Bird', 'I can fly over the river.', '我能飞过这条河。'),
    ('Monkey', 'I can swing over the river.', '我能荡过这条河。'), ('Fish', 'I can swim across the river.', '我能游过这条河。'),
    ('Elephant', 'I can walk across the river.', '我能走过这条河。'), ('Rabbit', 'What can I do?', '我该怎么办呢？'),
    ('Elephant', 'Let me help you, Rabbit.', '让我来帮你吧，兔子。'), ('Rabbit', 'Thank you, Elephant.', '谢谢你，大象。')),
], 'words': [
  W('lion', '狮子', '🦁', "I'm a lion.", '我是一头狮子。'),
  W('monkey', '猴子', '🐒', 'Andy is a monkey.', '安迪是一只猴子。'),
  W('rabbit', '兔子', '🐰', "I'm a rabbit.", '我是一只兔子。'),
  W('elephant', '大象', '🐘', 'Bobby is an elephant.', '波比是一头大象。'),
  W('kangaroo', '袋鼠', '🦘', 'Jump like a kangaroo.', '像袋鼠一样跳。'),
  W('fish', '鱼', '🐟', 'Swim like a fish.', '像鱼一样游泳。'),
  W('bird', '鸟', '🐦', 'Fly like a bird.', '像鸟一样飞翔。'),
  W('run', '跑', '🏃', 'I can run.', '我能跑。'),
  W('jump', '跳', '🤸', 'I can jump.', '我能跳。'),
  W('walk', '走', '🚶', 'I can walk.', '我能走。'),
  W('swim', '游泳', '🏊', 'I can swim.', '我会游泳。'),
  W('fly', '飞', '🪽', 'I can fly.', '我会飞。'),
  W('swing', '荡秋千', 'pics/swing.svg', 'I can swing.', '我会荡秋千。'),
]})

units.append({'id': 'r2', 'no': 'Revision 2', 'title': 'Revision (II)', 'cn': '复习二', 'lessons': [
  lesson('r2-game', "Let's play",
    ('Boy', "I'm a bird.", '我是一只鸟。'), ('Boy', 'I can fly.', '我会飞。'),
    ('Girl', 'I like orange.', '我喜欢橙色。'), ('Girl', 'I like purple.', '我喜欢紫色。'),
    ('Girl', 'Do you have a watch?', '你有手表吗？'), ('Boy', "No, I don't.", '不，我没有。')),
], 'words': []})

# 每个单元在电子书里的页码范围（电子书页 = 印刷页 + 3）
PAGES = {'u1': (4, 11), 'u2': (12, 19), 'u3': (20, 27), 'r1': (28, 28), 'u4': (29, 36), 'u5': (37, 44), 'u6': (45, 53), 'r2': (54, 54)}
for u in units: u['pages'] = list(PAGES[u['id']])
# 书页上的可点区域：tools/spots.json（自动生成后逐页人工核对过）{页码: [{k: 句子或单词的音频名, b: [x, y, 宽, 高]（占页面比例）}]}
import os
spots = json.load(open('tools/spots.json')) if os.path.exists('tools/spots.json') else {}
pages = [{'n': n, 'spots': [{'k': s['k'], 'b': s['b']} for s in spots.get(str(n), [])]} for n in range(1, 58)]

boys = 'Adam Allen Ben Billy Brandon Brian Calvin Carl Chad Chase Danny David Derek Dylan Gill Harry Hugo Ian Jack Joe Justin Max Michael Oscar Peter Rick Steven'.split()
girls = 'Alyssa Alice Amanda Angela Donna Gina Hanna Jasmine Jessica Joy Julia Kate Kelly Laura Lily Linda Lucia Monica Natalie Rose Sally Sarah Shelly Sunny Tina Vanessa Wilma'.split()
extra = [
  lesson('intro', 'Hello!', ('Andy', "I'm Andy.", '我是安迪。'), ('Koto', "I'm Koto.", '我是库图。'), ('Mr Leo', "I'm Mr Leo.", '我是狮子老师。'),
    ('Amy', "I'm Amy.", '我是艾米。'), ('Bobby', "I'm Bobby.", '我是波比。')),
  lesson('titles', 'Units', *[(N, f"{u['no']}. {u['title']}.", f"第{'一二三四五六'[int(u['no'][-1]) - 1]}单元：{u['cn']}") for u in units if u['no'].startswith('Unit')]),
  lesson('names', 'English names', *[(N, f'{x}.', f'{x}（英文名）') for x in boys + girls]),
]

book = {'book': {'title': '英语口语 一年级上册', 'sub': '广州版 · 广州出版社', 'note': '课文按 2026 年在用的广州版课本整理，读音为电脑合成的标准发音。'},
        'voices': {
          'teacher': 'A warm, friendly young American woman primary school English teacher, clear standard American accent, speaking slowly and cheerfully to young children.',
          'man': 'A kind, friendly middle-aged American man teacher with a warm deep voice, clear standard American accent, speaking slowly to young children.',
          'boy': 'A lively, cheerful seven-year-old American boy, clear native English pronunciation, speaking a little slowly.',
          'boy2': 'A friendly, bright eight-year-old American boy, clear native English pronunciation, speaking a little slowly.',
          'bigboy': 'A gentle, slightly deep-voiced ten-year-old American boy, calm and kind, clear native English pronunciation, speaking slowly.',
          'girl': 'A sweet, cheerful seven-year-old American girl, clear native English pronunciation, speaking a little slowly.',
          'girl2': 'A bright, happy eight-year-old British girl, clear native English pronunciation, speaking a little slowly.',
        },
        # 人名（尤其拼音名）英文识别听不准，打分时只要读了就算对
        'names': ['Andy', 'Koto', 'Amy', 'Bobby', 'Leo', 'Gao', 'Zhou', 'Yongxian', 'Julia', 'Chen', 'Jiamin', 'Xiaoling', 'Ben', 'Sue', 'Jim'],
        'cast': cast, 'units': units, 'extra': extra, 'pages': pages}
json.dump(book, open('data/book.json', 'w'), ensure_ascii=False, indent=1)
print(sum(len(l['lines']) for u in units for l in u['lessons']), 'lines', sum(len(u['words']) for u in units), 'words')
