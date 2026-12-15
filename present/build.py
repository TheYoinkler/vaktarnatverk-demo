# Assembles present/index.html from template.html + slides_src.html + reused deck illustrations.
import pathlib, re, time
D = pathlib.Path(__file__).parent
L = pathlib.Path('/home/claude/deck/root/project/slides')
cover = (L / 'cover.html').read_text()
net = re.search(r'<svg class="netbg".*?</svg>', cover, re.S).group(0)
speak = (L / 'speak.html').read_text()
watch = (L / 'watch.html').read_text()
for a, b in [('<p class="eyebrow a-rise" style="--i:0">The watch</p>', '<p class="eyebrow a-rise" style="--i:0">Our solution</p>'),
             ('One button. Three gestures.', 'The guard network watch'), ('Amber – colleagues', 'Alert – colleagues')]:
    assert a in watch, a; watch = watch.replace(a, b)
slides = (D / 'slides_src.html').read_text()
slides = slides.replace('<!--NETSVG-->', net).replace('<!--SPEAK-->', speak).replace('<!--WATCH-->', watch)
page = (D / 'template.html').read_text().replace('<!--SLIDES-->', slides).replace('__V__', str(int(time.time())))
(D / 'index.html').write_text(page)
print('ok', len(page), slides.count('<section'))
