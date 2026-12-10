import asyncio,json,os
from playwright.async_api import async_playwright
BASE='http://localhost:8080'
HISTORIES=['የአባልነት ታሪክ','የአመራር ታሪክ','የመገኘት መረጃ','የትምህርት ታሪክ']
async def state(page):
 return await page.evaluate('''()=>{const s=JSON.parse(localStorage.getItem('ssms-db-v1:baja')).state;const u=s.users.find(u=>u.role==='manager');return {user:u,student:s.students.find(x=>x.id===u.studentId),years:s.academicYears}}''')
async def measure(page,label,width):
 await page.wait_for_timeout(650)
 assert await page.evaluate('document.documentElement.scrollWidth<=innerWidth'),(width,label,'page overflow')
 for d in await page.get_by_role('dialog').all():
  if not await d.is_visible():continue
  box=await d.bounding_box();v=page.viewport_size
  assert box and box['x']>=-1 and box['y']>=-1 and box['x']+box['width']<=width+1 and box['y']+box['height']<=v['height']+1,(label,box)
  assert await d.evaluate('(d)=>d.scrollWidth<=d.clientWidth+1'),(label,'dialog overflow')
 await page.screenshot(path=f'/tmp/browser/chair-verified/{width}-{label}.png')
async def run(page,width):
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
 await page.goto(BASE+'/baja/login');await page.get_by_role('button',name='የሰንበት ትምህርት ቤቱ ሰብሳቢ',exact=True).click();await page.wait_for_url('**/baja/dashboard');await page.wait_for_timeout(500)
 before=await state(page);assert before['user']['role']=='manager';student=before['student'];assert student['classId']==''
 active=next(y for y in before['years'] if y['status']=='active');assert student['joinDate']==active['startDate'],(student['joinDate'],active)
 await measure(page,'chair-dashboard',width)
 await page.get_by_role('link',name='የተማሪነቴ ገጽ',exact=True).click();await page.wait_for_url('**/dashboard?mode=student');await page.get_by_text('ክፍል የለውም',exact=True).wait_for();await measure(page,'student-dashboard',width)
 await page.get_by_role('link',name='ወደ ሰብሳቢነቴ ገጽ ተመለስ',exact=True).click();await page.wait_for_url('**/baja/dashboard')
 await page.goto(BASE+'/baja/students');await page.wait_for_timeout(400)
 yearpick=page.locator('select').first;assert await yearpick.input_value()==active['id']
 options=await yearpick.locator('option').all_text_contents();assert not any('ሁሉም' in o for o in options)
 row=page.locator('.row-click:visible').filter(has_text=student['fullName']);assert await row.count()==1
 await row.click();dialog=page.get_by_role('dialog').last
 await measure(page,'student-profile',width)
 strip=dialog.locator('[data-scrollable-strip]').first;nav=strip.get_by_role('tablist')
 overflow=await nav.evaluate('(x)=>x.scrollWidth>x.clientWidth+1')
 if overflow:
  right=strip.get_by_role('button',name='ወደ ቀኝ አንሸራትት',exact=True);assert await right.is_visible();await right.click();await page.wait_for_timeout(450);assert await nav.evaluate('(x)=>x.scrollLeft>0');await strip.get_by_role('button',name='ወደ ግራ አንሸራትት',exact=True).click()
 for name in HISTORIES:
  tab=dialog.get_by_role('tab',name=name,exact=True);await tab.click();assert await tab.get_attribute('aria-selected')=='true';await measure(page,'history-'+str(HISTORIES.index(name)),width)
 await dialog.get_by_role('button',name='ዝጋ',exact=True).first.click()
 # Year-only roster uses real registration/enrollment membership, not all-years duplication.
 for y in before['years']:
  await yearpick.select_option(y['id']);await page.wait_for_timeout(250)
  expected=y['startDate']<=student['joinDate']<=y['endDate']
  assert (await page.locator('.row-click:visible').filter(has_text=student['fullName']).count()>0)==expected,(width,y)
 await page.goto(BASE+'/baja/classes');await page.wait_for_timeout(350);await page.get_by_role('button',name='ክፍል ይጨምሩ',exact=True).first.click()
 d=page.get_by_role('dialog').last;classname='ሰብሳቢ ሙከራ '+str(width);await d.locator('#class-name').fill(classname);await d.locator('select').select_option(active['id']);await measure(page,'create-class',width);await d.get_by_role('button',name='ያስቀምጡ',exact=True).click();await d.wait_for(state='hidden')
 await page.goto(BASE+'/baja/students');await page.wait_for_timeout(350);await page.locator('.row-click:visible').filter(has_text=student['fullName']).click();d=page.get_by_role('dialog').last;await d.get_by_role('button',name='ያስተካክሉ',exact=True).click();await d.locator('#notes').fill('የሰብሳቢ ማረጋገጫ')
 select=d.locator('select').filter(has=page.locator('option',has_text=classname));await select.select_option(label=classname);await measure(page,'edit-assign',width);await d.get_by_role('button',name='ያስቀምጡ',exact=True).click();await page.wait_for_timeout(600)
 after=await state(page);assert after['student']['notes']=='የሰብሳቢ ማረጋገጫ';assert after['student']['classId'];assert after['user']['role']==before['user']['role'];assert after['user'].get('password')==before['user'].get('password');assert after['user']['username']==before['user']['username'];assert after['student']['joinDate']==student['joinDate']
 await measure(page,'assigned-profile',width);await page.goto(BASE+'/baja/dashboard?mode=student');await page.get_by_text(classname,exact=True).wait_for();await measure(page,'assigned-student-dashboard',width)
 assert not errors,(width,errors)
 print(json.dumps({'width':width,'login':'chairperson-first','switching':'both ways','activeYearJoinDate':student['joinDate'],'yearRoster':'registration-year only','histories':4,'scrollControlsExercised':overflow,'classCreatedAndAssigned':True,'profileEdited':True,'roleAndCredentialsUnchanged':True,'pageAndConsoleErrors':errors,'overflow':False},ensure_ascii=False),flush=True)
async def main():
 os.makedirs('/tmp/browser/chair-verified',exist_ok=True)
 async with async_playwright() as p:
  b=await p.chromium.launch()
  for width in [390,768,1440]:
   context=await b.new_context(viewport={'width':width,'height':1000});page=await context.new_page();await run(page,width);await context.close()
  await b.close()
asyncio.run(main())
