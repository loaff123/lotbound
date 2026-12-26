"""Chromium product checks. No personal files or third-party fixtures."""
from contextlib import contextmanager
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
import shutil
import subprocess
from hashlib import sha256
import sys

from playwright.sync_api import sync_playwright, expect
from release import ROOT, WEB, stage

@contextmanager
def site(live):
    if live:
        yield 'https://loaff123.github.io/lotbound/'
        return
    with TemporaryDirectory() as temp:
        stage(Path(temp)/'lotbound')
        handler = partial(SimpleHTTPRequestHandler, directory=temp)
        with ThreadingHTTPServer(('127.0.0.1',0), handler) as server:
            thread=Thread(target=server.serve_forever,daemon=True)
            thread.start()
            try:
                yield f'http://127.0.0.1:{server.server_port}/lotbound/'
            finally:
                server.shutdown()
                thread.join()


def exercise(browser, url, dest, width, height):
    page = browser.new_page(viewport=dict(width=width,height=height))
    page.set_default_timeout(12000)
    errors, requests = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('requestfailed', lambda r: errors.append(r.url))
    page.on('console',lambda x: errors.append(x.text) if x.type in ['warning','error'] else None)
    page.on('response',lambda r: errors.append(r.url) if r.status>=400 else None)
    page.context.on('request',lambda r: requests.append((r.method,r.url)))

    loc=page.locator
    def fits():
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"),width
        assert page.evaluate("""()=>[...document.querySelectorAll('input:not([hidden]),button,select')]
            .every(e=>e.labels?.length||e.textContent.trim()||e.ariaLabel)""")
    def ready():
        expect(loc('#analysis')).to_be_visible()
        expect(loc('#plan')).to_be_visible()
    def downloads():
        for key,name in [('spec','spec.csv'),('audit','audit.json'),('profiles','profiles.csv'),('sheet','worksheet.txt')]:
            with page.expect_download() as info:
                loc('#'+key).click()
            item=info.value
            assert item.suggested_filename==name
            assert item.path().read_bytes()==(dest/'cli'/name).read_bytes(),name
    page.goto(url)
    ready()
    page.reload()
    ready()
    expect(loc('#metrics b')).to_have_text(['31.39','40','4.76%','9.89%'])
    expect(loc('#hero')).to_contain_text('Inspect 26')
    expect(loc('#decision')).to_contain_text('Draw 14')
    expect(loc('#tray button')).to_have_count(26)
    expect(loc('#matrix .red').first).to_contain_text('26.4319%')
    expect(loc('#graph polyline')).to_have_count(4)
    assert page.evaluate("""()=>{
        const a=document.querySelector('polyline.best').points
        const m=document.querySelector('.marker').x1.baseVal.value
        return a.length===81 && a[19].y<a[0].y && a[19].y<a[50].y && Math.abs(a[19].x-m)<.01
    }""")
    fits()
    page.screenshot(path=dest/f'en-{width}.png',full_page=True)
    page.keyboard.press('Tab')
    expect(loc('#lang')).to_be_focused()
    page.keyboard.press('Enter')
    expect(loc('html')).to_have_attribute('lang','zh-CN')
    expect(loc('#hero')).to_contain_text('先抽 26')
    fits()
    page.screenshot(path=dest/f'zh-{width}.png',full_page=True)
    loc('#lang').click()
    loc('#y').fill('0')
    expect(loc('#decision')).to_contain_text('Accept · Units checked: 40')
    loc('#y').fill('1')
    expect(loc('#decision')).to_contain_text('Reject')
    loc('#y').fill('15')
    expect(loc('#decision')).to_contain_text('0 to 14')
    box=loc('#tray button').first
    box.press('Space')
    expect(loc('#decision')).to_contain_text('Accept · Units checked: 26')
    expect(loc('#second')).to_be_hidden()
    box.press('Space')
    box.press('ArrowRight')
    expect(loc('#tray button').nth(1)).to_be_focused()
    page.keyboard.press('Space')
    expect(loc('#decision')).to_contain_text('Reject · Units checked: 26')
    loc('#x').fill('27')
    expect(loc('#decision')).to_contain_text('0 to 26')
    loc('#clear').click()
    loc('#oc').click()
    loc('#full').check()
    loc('#D').press('End')
    expect(loc('#cursor')).to_have_text('500 / 500')
    expect(loc('#readout b').first).to_have_text('0.000%')
    loc('#D').fill('200')
    expect(loc('#readout b').first).to_have_text('<0.001%')
    expect(loc('#readout div').first).to_contain_text('Second draw <0.1%')
    loc('#D').fill('400')
    expect(loc('#readout b').first).to_have_text('<0.001%')
    loc('#D').press('Home')
    expect(loc('#readout b').first).to_have_text('100.000%')
    loc('#work').click()
    expect(loc('#readout b').first).to_have_text('26.000')
    loc('#fractions').locator('..').locator('summary').press('Enter')
    expect(loc('#fractions')).to_contain_text('D = 19')
    fits()
    downloads()
    loc('#alpha').fill('50')
    expect(loc('#analysis')).to_be_hidden()
    loc('#apply').click()
    expect(loc('#feedback')).to_contain_text('49.99%')
    loc('#alpha').fill('5.001')
    loc('#apply').click()
    expect(loc('#feedback')).to_contain_text('two decimals')
    loc('#reset').click()
    ready()
    loc('#case').select_option('limited')
    expect(loc('#feedback')).to_contain_text('No feasible plan')
    expect(loc('#plan')).to_be_hidden()
    loc('#case').select_option('narrow')
    ready()
    expect(loc('#trade')).to_contain_text('No single draw')
    loc('#case').select_option('edge')
    ready()
    expect(loc('#matrix')).to_contain_text('50 + 50')
    loc('#case').select_option('large')
    ready()
    expect(loc('#tray button')).to_have_count(69)
    fits()
    count=len(requests)
    page.context.set_offline(True)
    loc('#file').set_input_files(ROOT/'examples/broken.csv')
    expect(loc('#feedback')).to_contain_text('B ∈')
    expect(loc('#analysis')).to_be_hidden()
    loc('#file').set_input_files(ROOT/'examples/incoming.csv')
    ready()
    expect(loc('#case')).to_have_value('file')
    loc('#cap').fill('37')
    loc('#cap').press('Enter')
    ready()
    expect(loc('#metrics b').nth(1)).to_have_text('37')
    loc('#reset').click()
    ready()
    downloads()
    assert len(requests)==count
    page.context.set_offline(False)
    for name in WEB:
        if name=='.nojekyll':
            continue
        data=page.evaluate("""async name=>{
            const r=await fetch(name,{cache:'no-store'})
            if(!r.ok) throw Error(name)
            return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await r.arrayBuffer())))
        }""",name)
        assert bytes(data)==sha256((ROOT/name).read_bytes()).digest(),name
    assert not errors,errors
    assert all(m=='GET' and u.startswith(url) for m,u in requests),requests
    page.close()
    print('PASS',width,height,'assets, layout, keyboard, language, lot profile, file privacy, downloads')


if __name__=='__main__':
    output=Path(sys.argv[1]).resolve()
    output.mkdir(parents=True)
    subprocess.run(['node','cli.mjs','demo',output/'cli'],cwd=ROOT,
                   check=True,stdout=subprocess.DEVNULL)
    with site('--live' in sys.argv) as base, sync_playwright() as p:
        with p.chromium.launch(executable_path=shutil.which('chromium')) as b:
            print(base,b.version)
            for view in [(1366,900),(390,844),(320,720),(768,1024)]:
                exercise(b,base,output,*view)
