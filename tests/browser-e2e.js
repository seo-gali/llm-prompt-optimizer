export async function runBrowserE2E(page, origin) {
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const modelIds = ['qwen3.5:4b', 'qwen2.5-coder:7b', 'granite4.2:3b', 'team/custom-model:latest'];
  const calls = { student: [] };
  let studentError = null;
  let modelError = null;
  let available = true;
  let heldRequest;
  let output = '첫 번째 응답: 사용자가 평가할 실제 텍스트';
  const errors = [];
  const expectFocus = async selector => {
    try {
      await page.waitForFunction(css => document.activeElement?.matches(css), selector);
    } catch (error) {
      const actual = await page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName);
      throw new Error(`포커스 예상 ${selector}, 실제 ${actual}. ${error.message}`);
    }
  };
  // 라벨이 두 줄로 꺾이면 버튼 높이가 달라짐
  const expectButtons = async () => {
    const tall = await page.evaluate(() => [...document.querySelectorAll('button')].filter(el => el.checkVisibility() && el.offsetHeight !== 44).map(el => el.textContent + el.offsetHeight));
    assert(!tall.length, `버튼 높이 ${await page.evaluate(() => innerWidth)}: ${tall}`);
  };
  // 1280x720 첫 화면에 채워진 버튼 하나만 노출
  const expectPrimary = async name => {
    await page.setViewportSize({ width: 1280, height: 720 });
    const found = await page.evaluate(() => [...document.querySelectorAll('main button:not(.secondary)')].map(el =>
      ({ name: el.textContent, visible: el.getBoundingClientRect().bottom + scrollY <= innerHeight })));
    assert(found.length === 1 && found[0].name === name && found[0].visible, `주요 동작 ${name}: ${JSON.stringify(found)}`);
  };
  const onPageError = (error) => errors.push(error.message);
  page.on('pageerror', onPageError);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
  const handler = async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/window') return route.continue();
    const body = route.request().method() === 'POST' ? route.request().postDataJSON() : null;
    let response;
    if (path === '/api/models') {
      response = modelError ?? { models: modelIds.map((id) => ({ id, available })) };
    } else if (path === '/api/student/run') {
      calls.student.push(body);
      if (body.prompt === '느린 답변 중지') {
        heldRequest = route;
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 80));
      response = studentError ?? { model: body.model, output };
    } else throw new Error(`예상하지 않은 API: ${path}`);
    await route.fulfill({ status: response.error ? response.status : 200, contentType: 'application/json', body: JSON.stringify(response) })
      // 화면에서 중지한 요청은 이미 끝난 상태
      .catch(error => { if (!error.message.includes('already handled')) throw error; });
  };
  await page.route(`${origin}/api/**`, handler);
  try {
    await page.goto(origin);
    const head = await page.evaluate(() => ({ title: document.title,
      description: document.querySelector('meta[name=description]')?.content, icon: document.querySelector('link[rel=icon]')?.getAttribute('href') }));
    assert(head.title.includes('LLM Prompt Optimizer') && head.description && head.icon === '/favicon.svg', '제목, 설명, 파비콘');
    assert((await page.request.get(origin + head.icon)).ok(), '파비콘 응답');
    assert(await page.evaluate(async () => [...await document.fonts.ready].some(font => font.family.includes('Pretendard') && font.status === 'loaded')), 'Pretendard 글꼴 로드');
    assert((await page.locator('footer').innerText()).includes(String(new Date().getFullYear())), '저작권 연도');
    assert(await page.locator('[placeholder]').count() === 0, '플레이스홀더 없음');
    assert(await page.evaluate(() => [...document.querySelectorAll('a[href^="#"]')].every(a => document.getElementById(a.hash.slice(1)))), '문서 내 링크');
    await page.getByRole('button', { name: '모델 새로고침' }).waitFor();
    await page.waitForFunction(() => !document.querySelector('#student-model').disabled);
    assert(await page.locator('#student-model option').count() === modelIds.length, 'Student 모델 수');
    assert(!await page.locator('#student-model').innerText().then((text) => text.includes('embedding')), '임베딩 제외');
    assert(await page.getByRole('button', { name: '하위 모델 실행', exact: true }).isDisabled(), '빈 입력 차단');
    for (const width of [320, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await expectButtons();
    }
    await expectPrimary('하위 모델 실행');
    await page.keyboard.press('Tab');
    await expectFocus('.skip-link');
    await page.keyboard.press('Enter');
    await expectFocus('#workspace');
    await page.keyboard.press('Tab');
    await expectFocus('#prompt');
    await page.keyboard.press('Tab');
    await expectFocus('#student-model');
    assert(await page.locator('#student-model').evaluate(el => parseFloat(getComputedStyle(el).outlineWidth) >= 2), '키보드 포커스 테두리');
    const tree = await page.locator('main').ariaSnapshot();
    assert(tree.includes('combobox "하위 모델"') && tree.includes('textbox "프롬프트"'), '접근성 트리의 입력 이름');
    await page.keyboard.press('Tab');
    await expectFocus('#refresh-models');
    await page.locator('#prompt').focus();
    await page.keyboard.insertText('   ');
    await page.keyboard.press('Tab');
    const refreshTop = () => page.locator('#refresh-models').evaluate(el => el.getBoundingClientRect().top);
    await page.locator('#prompt[aria-invalid=true]').waitFor();
    const invalidTop = await refreshTop();
    await page.locator('#prompt').fill('가');
    assert(await refreshTop() === invalidTop, '입력 오류 표시 시 버튼 위치 고정');
    await page.locator('#prompt').fill('느린 답변 중지');
    await page.getByRole('button', { name: '하위 모델 실행', exact: true }).click();
    await page.getByRole('timer').filter({ hasText: /[1-9]\d*초 경과/ }).waitFor();
    const card = page.getByRole('region', { name: '하위 모델 작업 진행 상황' });
    assert(await card.getByRole('listitem').count() === 4, '로컬 실행 4단계');
    assert((await card.innerText()).includes(modelIds[0]), '실행 카드의 선택 모델');
    const themes = new Set();
    for (const [width, colorScheme] of [[320, 'dark'], [1280, 'light']]) {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await page.setViewportSize({ width, height: 900 });
      const layout = await card.evaluate(el => ({
        color: getComputedStyle(el).color,
        fits: el.scrollWidth <= el.clientWidth && document.documentElement.scrollWidth <= innerWidth,
      }));
      themes.add(layout.color);
      assert(layout.fits, '진행 카드 가로 넘침 ' + width);
    }
    assert(themes.size === 2, '시스템 밝기 설정 반영');
    assert(await page.locator('#prompt').isDisabled(), '실행 중 입력 잠금');
    await expectFocus('#stop-student');
    await page.keyboard.press('Enter');
    await expectFocus('#prompt');
    await page.getByRole('status').filter({ hasText: '실행을 중지했습니다' }).waitFor();
    assert(await card.getAttribute('data-state') === 'stopped', '중지 위치 표시');
    await heldRequest.abort();
    assert(await page.locator('#prompt').inputValue() === '느린 답변 중지', '중지 후 최초 입력 유지');
    assert(await page.getByRole('article').count() === 0, '중지 후 결과 없음');
    for (const model of modelIds) {
      await page.getByLabel('하위 모델', { exact: true }).selectOption(model);
      await page.locator('#prompt').fill('요청한 작업만 수행하세요.');
      if (model === 'qwen3.5:4b') {
        await page.locator('#refresh-models').focus();
        await page.keyboard.press('Tab');
        assert(await page.getByRole('button', { name: '하위 모델 실행', exact: true }).evaluate((button) => button === document.activeElement), '키보드 실행 버튼 접근');
        await page.keyboard.press('Enter');
      } else await page.getByRole('button', { name: '하위 모델 실행', exact: true }).click();
      await page.getByRole('article', { name: '현재 결과', exact: true }).waitFor();
      assert(calls.student.at(-1).model === model, '선택 Student 실행');
      await expectFocus('#results-title');
      await expectPrimary('프롬프트 수정');
      await page.keyboard.press('Tab');
      await expectFocus('summary');
      await page.keyboard.press('Tab');
      await expectFocus('.output');
      await page.keyboard.press('Tab');
      assert(await page.getByRole('button', { name: '결과 확정' }).evaluate(el => el === document.activeElement), '결과 평가 순서');
      await page.keyboard.press('Enter');
      await expectFocus('#copy-prompt');
      await expectPrimary('프롬프트 복사');
      await page.getByRole('status').filter({ hasText: '결과를 확정했습니다.' }).waitFor();
      // 확인 없이 지워지지 않음: Escape 로 취소 후 다시 확인
      await page.getByRole('button', { name: '새 작업', exact: true }).click();
      await page.getByRole('dialog').waitFor();
      await page.keyboard.press('Escape');
      assert(await page.getByRole('article').count() === 1, '새 작업 취소 시 결과 유지');
      await page.getByRole('button', { name: '새 작업', exact: true }).click();
      await page.getByRole('button', { name: '지우고 새 작업' }).click();
      await expectFocus('#prompt');
      assert(await page.locator('#prompt').getAttribute('aria-invalid') === 'false', '새 작업의 오류 초기화');
      assert(await page.locator('#prompt').inputValue() === '', '새 작업 초기화');
      assert(await page.getByRole('article').count() === 0, '새 작업 결과 초기화');
    }
    await page.getByLabel('하위 모델', { exact: true }).selectOption('qwen2.5-coder:7b');
    await page.locator('#prompt').fill('코드를 작성하세요.');
    const beforeInitial = calls.student.length;
    await page.getByRole('button', { name: '하위 모델 실행', exact: true }).evaluate((button) => { button.click(); button.click(); });
    await page.getByRole('article', { name: '현재 결과', exact: true }).waitFor();
    assert(calls.student.length === beforeInitial + 1, 'Student 중복 제출 차단');
    assert(await page.getByLabel('하위 모델', { exact: true }).isDisabled(), '세션 Student 고정');
    await page.getByRole('button', { name: '프롬프트 수정', exact: true }).click();
    await expectFocus('#feedback');
    await expectPrimary('요청문 복사');
    // 직접 고치면 재실행이 주요 동작, 되돌리면 다시 요청문 복사
    await page.locator('#prompt').fill('직접 고친 프롬프트');
    await expectPrimary('하위 모델 재실행');
    await page.locator('#prompt').fill('코드를 작성하세요.');
    await expectPrimary('요청문 복사');
    const request = async () => {
      await page.getByRole('button', { name: '요청문 복사' }).click();
      await page.getByRole('status').filter({ hasText: '요청문을 복사했습니다.' }).waitFor();
      const text = await page.evaluate(() => navigator.clipboard.readText());
      return { text, data: JSON.parse(text.slice(text.indexOf('{'))) };
    };
    const sent = { model: 'qwen2.5-coder:7b', prompt: '코드를 작성하세요.', studentOutput: output, feedback: '' };
    assert(JSON.stringify((await request()).data) === JSON.stringify(sent), '아쉬운 점 없이 요청문 복사');
    await page.getByLabel('결과에서 아쉬운 점 (선택)').fill('기능을 "하나"만 남기세요.');
    const { text, data } = await request();
    assert(JSON.stringify(data) === JSON.stringify({ ...sent, feedback: '기능을 "하나"만 남기세요.' }), '요청문의 데이터');
    assert(text.includes('수정된 프롬프트 본문만 반환하세요.') && text.includes('코드 블록 하나에 넣어 주세요.'), '요청문의 지침');
    assert(calls.student.length === beforeInitial + 1, '요청문 복사 후 자동 실행 없음');
    await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('denied')); });
    await page.getByRole('button', { name: '요청문 복사' }).click();
    await page.getByRole('alert').filter({ hasText: '클립보드 접근이 거부되었습니다' }).waitFor();
    await expectFocus('#request-error');
    await page.keyboard.press('Tab');
    await expectFocus('.error-banner button');
    await page.keyboard.press('Enter');
    await expectFocus('#feedback');
    await page.evaluate(() => { delete navigator.clipboard.writeText; });
    const edited = '  편집한 한글 프롬프트\n요청한 코드만 작성하세요.  ';
    await page.locator('#prompt').fill(edited);
    assert(await page.getByRole('button', { name: '프롬프트 복사' }).count() === 0, '확정 전 프롬프트 복사 미표시');
    studentError = { status: 504, error: { code: 'UPSTREAM_TIMEOUT', message: 'Ollama Student 호출 시간이 초과되었습니다.' } };
    await page.getByRole('button', { name: '하위 모델 재실행' }).click();
    await page.getByRole('alert').filter({ hasText: 'Ollama Student' }).waitFor();
    assert(await card.getAttribute('data-state') === 'failed', '실패 위치 표시');
    assert(await page.locator('#prompt').inputValue() === edited, 'Student 오류 시 편집 유지');
    // 모델 안내는 이름 옆에 표시
    const helpBox = await page.locator('#model-help').boundingBox();
    const labelBox = await page.locator('label[for="student-model"]').boundingBox();
    assert(helpBox.x > labelBox.x + labelBox.width && Math.abs(helpBox.y - labelBox.y) < labelBox.height, '모델 안내 위치');
    // 실행하지 않은 수정안은 확정 결과의 프롬프트로 내보내지 않음
    await page.getByRole('button', { name: '결과 확정' }).click();
    await page.getByRole('button', { name: '프롬프트 복사' }).click();
    await page.getByRole('status').filter({ hasText: '프롬프트를 복사했습니다.' }).waitFor();
    assert(await page.evaluate(() => navigator.clipboard.readText()) === '코드를 작성하세요.', '확정 결과를 만든 프롬프트 복사');
    await page.getByRole('button', { name: '프롬프트 수정', exact: true }).click();
    assert((await page.getByRole('article', { name: '현재 결과', exact: true }).innerText()).includes(output), 'Student 오류 시 결과 유지');
    studentError = null;
    output = '두 번째 응답: 편집 프롬프트 재실행 결과';
    await page.getByRole('button', { name: '하위 모델 재실행' }).click();
    await page.getByRole('article', { name: '재실행 결과', exact: true }).waitFor();
    assert(calls.student.at(-1).model === 'qwen2.5-coder:7b', '동일 Student 재실행');
    assert(calls.student.at(-1).prompt === edited.trim(), '편집 프롬프트 재실행');
    assert((await page.getByRole('article', { name: '직전 결과', exact: true }).innerText()).includes('첫 번째 응답'), '직전 결과 보존');
    assert((await page.getByRole('article', { name: '재실행 결과', exact: true }).innerText()).includes(output), '새 결과 표시');
    await page.getByRole('button', { name: '프롬프트 수정', exact: true }).click();
    await page.locator('#prompt').fill('x'.repeat(1000));
    for (const width of [320, 375, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const dimensions = await page.evaluate(() => ({ viewport: innerWidth, scroll: document.documentElement.scrollWidth }));
      await expectButtons();
      assert(dimensions.scroll <= dimensions.viewport, `가로 오버플로 ${width}: ${JSON.stringify(dimensions)}`);
    }
    await page.setViewportSize({ width: 375, height: 800 });
    await page.getByRole('link', { name: 'LLM Prompt Optimizer' }).click();
    assert(new URL(page.url()).hash === '#workspace', '로고 클릭');
    // 빈 곳을 눌러도 작업 영역 전체에 테두리가 생기지 않음
    await page.locator('.messages').click({ position: { x: 2, y: 2 } });
    assert(await page.locator('#workspace').evaluate(el => el === document.activeElement && getComputedStyle(el).outlineStyle === 'none'), '작업 영역 테두리 없음');
    // 결과가 있으면 새로고침 전에 확인하고 비운 상태로 시작
    let warned = 0;
    page.once('dialog', dialog => { warned++; return dialog.accept(); });
    await page.reload();
    await page.waitForFunction(() => document.querySelector('#student-model')?.disabled === false);
    assert(warned === 1 && await page.locator('#prompt').inputValue() === '', '새로고침 확인');
    await page.locator('#prompt').fill('');
    await page.evaluate(() => navigator.clipboard.writeText('가'.repeat(8001)));
    await page.locator('#prompt').press('Control+V');
    await page.getByRole('alert').filter({ hasText: '8,000자를 넘는 부분은 잘렸습니다.' }).waitFor();
    await page.getByRole('button', { name: '새 작업', exact: true }).click();
    await page.getByRole('button', { name: '지우고 새 작업' }).click();
    // 초기화는 확인창이 닫힌 뒤에 실행
    await page.waitForFunction(() => document.querySelector('#prompt').value === '');
    available = false;
    await page.getByRole('button', { name: '모델 새로고침' }).click();
    await page.waitForFunction(() => !document.querySelector('#refresh-models').disabled);
    await page.locator('#prompt').fill('모델 없음');
    assert(await page.getByRole('button', { name: '하위 모델 실행', exact: true }).isDisabled(), '모델 미설치 실행 차단');
    modelIds.length = 0;
    await page.getByRole('button', { name: '모델 새로고침' }).click();
    await page.waitForFunction(() => document.querySelector('#student-model').options.length === 1);
    assert(await page.locator('#student-model').isDisabled(), '빈 목록에서 선택 차단');
    available = true;
    modelIds.push('new-local:v3');
    await page.getByRole('button', { name: '모델 새로고침' }).click();
    await page.waitForFunction(() => document.querySelector('#student-model').value === 'new-local:v3');
    assert(await page.getByRole('button', { name: '하위 모델 실행', exact: true }).isEnabled(), '새 모델 동적 선택');
    modelError = { status: 503, error: { code: 'SERVICE_UNAVAILABLE', message: 'Ollama 연결 실패' } };
    await page.getByRole('button', { name: '모델 새로고침' }).click();
    await page.getByRole('alert').filter({ hasText: '모델 조회 오류' }).waitFor();
    assert(await page.locator('#model-help').count() === 0, '조회 오류와 모델 안내 중복 없음');
    assert(await page.locator('#prompt').inputValue() === '모델 없음', '연결 오류 시 입력 유지');
    // 앱 서버가 끊긴 상태
    await page.route(origin + '/api/models', route => route.abort('connectionrefused'), { times: 1 });
    await page.getByRole('button', { name: '모델 새로고침' }).click();
    await page.getByRole('alert').filter({ hasText: '앱 서버에 연결할 수 없습니다' }).waitFor();
    const missing = await page.goto(origin + '/없는-주소');
    assert(missing.status() === 404, '맞춤 404 상태');
    // 창 연결 요청이 진행 중일 때 가로채기를 해제하면 같은 요청이 두 번 처리됨
    const connected = page.waitForResponse(origin + '/api/window');
    await page.getByRole('link', { name: '작업 화면으로' }).click();
    await connected;
    await page.getByRole('button', { name: '모델 새로고침' }).waitFor();
    assert(errors.length === 0, `브라우저 예외: ${errors.join(', ')}`);
    return { result: 'PASS', mode: '모델 조회·Student 모의 응답', studentRequests: calls.student.length, checks: [
      '본문 바로가기, 키보드 포커스 순서와 테두리, 접근성 트리 입력 이름', '입력 검증, 오류 복구, 새로고침 전 확인',
      '작업 카드 4단계와 밝은/어두운 테마, 중지/실패 상태', '경과 시간과 중지 후 입력 보존', '기존/신규 모델 최초 실행 및 확정',
      '중복 제출 차단', '수정안에 따른 주요 버튼 전환', '요청문 복사의 지침과 데이터, 클립보드 거부 복구', 'Student 타임아웃 시 편집 보존', '동일 Student 재실행/비교', '빈 목록과 새 모델 탐색 및 연결 오류', '320/375/768/1440px 가로 오버플로 없음', '제목/설명/파비콘/저작권/문서 내 링크', '확정 프롬프트 복사, 로고, 404', '모델 안내 위치, 작업 영역 테두리 없음', '화면마다 채워진 버튼 하나, 1280x720 첫 화면의 주요 동작과 버튼 높이 통일',
    ] };
  } finally {
    await page.unroute(`${origin}/api/**`, handler);
    page.off('pageerror', onPageError);
  }
}
