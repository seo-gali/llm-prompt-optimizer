export async function runBrowserE2E(page, origin) {
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const modelIds = ['qwen3.5:4b', 'qwen2.5-coder:7b', 'granite4.2:3b'];
  const calls = { student: [], teacher: [] };
  let studentError = null;
  let teacherError = null;
  let modelError = null;
  let available = true;
  let output = '첫 번째 응답: 사용자가 평가할 실제 텍스트';
  const errors = [];
  const onPageError = (error) => errors.push(error.message);
  page.on('pageerror', onPageError);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
  const handler = async (route) => {
    const path = new URL(route.request().url()).pathname;
    const body = route.request().method() === 'POST' ? route.request().postDataJSON() : null;
    let response;
    if (path === '/api/models') {
      response = modelError ?? { models: modelIds.map((id) => ({ id, available })) };
    } else if (path === '/api/student/run') {
      calls.student.push(body);
      await new Promise((resolve) => setTimeout(resolve, 80));
      response = studentError ?? { model: body.model, output };
    } else if (path === '/api/prompts/revise') {
      calls.teacher.push(body);
      await new Promise((resolve) => setTimeout(resolve, 80));
      response = teacherError ?? { revisedPrompt: 'Teacher 수정 초안', teacherModel: 'mock-teacher' };
    } else throw new Error(`예상하지 않은 API: ${path}`);
    await route.fulfill({ status: response.error ? response.status : 200, contentType: 'application/json', body: JSON.stringify(response) });
  };
  await page.route(`${origin}/api/**`, handler);
  try {
    await page.goto(origin);
    await page.getByRole('button', { name: '모델 새로고침' }).waitFor();
    await page.waitForFunction(() => !document.querySelector('#student-model').disabled);
    assert(await page.locator('#student-model option').count() === modelIds.length, 'Student 모델 수');
    assert(!await page.locator('#student-model').innerText().then((text) => text.includes('embedding')), '임베딩 제외');
    assert(await page.getByRole('button', { name: 'Student 실행', exact: true }).isDisabled(), '빈 입력 차단');
    for (const model of modelIds) {
      await page.getByLabel('Student 모델', { exact: true }).selectOption(model);
      await page.getByLabel('최초 프롬프트').fill('요청한 작업만 수행하세요.');
      if (model === 'qwen3.5:4b') {
        await page.getByLabel('최초 프롬프트').focus();
        await page.keyboard.press('Tab');
        assert(await page.getByRole('button', { name: 'Student 실행', exact: true }).evaluate((button) => button === document.activeElement), '키보드 실행 버튼 접근');
        await page.keyboard.press('Enter');
      } else await page.getByRole('button', { name: 'Student 실행', exact: true }).click();
      await page.getByRole('article', { name: '현재 결과', exact: true }).waitFor();
      assert(calls.student.at(-1).model === model, '선택 Student 실행');
      assert(calls.teacher.length === 0, '최초 실행 Teacher 0회');
      await page.getByRole('button', { name: '만족 · 결과 확정' }).click();
      assert(calls.teacher.length === 0, '만족 종료 Teacher 0회');
      await page.getByRole('heading', { name: '현재 결과를 확정했습니다.' }).waitFor();
      await page.getByRole('button', { name: '새 작업', exact: true }).click();
      assert(await page.getByLabel('최초 프롬프트').inputValue() === '', '새 작업 초기화');
      assert(await page.getByRole('article').count() === 0, '새 작업 결과 초기화');
    }
    await page.getByLabel('Student 모델', { exact: true }).selectOption('qwen2.5-coder:7b');
    await page.getByLabel('최초 프롬프트').fill('코드를 작성하세요.');
    const beforeInitial = calls.student.length;
    await page.getByRole('button', { name: 'Student 실행', exact: true }).evaluate((button) => { button.click(); button.click(); });
    await page.getByRole('article', { name: '현재 결과', exact: true }).waitFor();
    assert(calls.student.length === beforeInitial + 1, 'Student 중복 제출 차단');
    assert(await page.getByLabel('Student 모델', { exact: true }).isDisabled(), '세션 Student 고정');
    await page.getByRole('button', { name: '개선 요청', exact: true }).click();
    assert(calls.teacher.length === 0, '개선 영역 열기만으로 Teacher 미호출');
    assert(await page.getByRole('button', { name: 'Teacher에 수정 요청' }).isDisabled(), '빈 피드백 차단');
    await page.getByLabel('문제점과 수정 방향').fill('요청하지 않은 기능을 제거하세요.');
    await page.getByRole('button', { name: 'Teacher에 수정 요청' }).evaluate((button) => { button.click(); button.click(); });
    await page.getByLabel('현재 편집 프롬프트').waitFor();
    assert(calls.teacher.length === 1, 'Teacher 중복 제출 차단');
    assert(calls.student.length === beforeInitial + 1, 'Teacher 후 자동 Student 실행 없음');
    assert(JSON.stringify(calls.teacher[0]) === JSON.stringify({ model: 'qwen2.5-coder:7b', prompt: '코드를 작성하세요.', studentOutput: output, feedback: '요청하지 않은 기능을 제거하세요.' }), 'Teacher 전송 필드');
    const edited = '  편집한 한글 프롬프트\n요청한 코드만 작성하세요.  ';
    await page.getByLabel('현재 편집 프롬프트').fill(edited);
    await page.getByRole('button', { name: '프롬프트 복사' }).click();
    await page.getByRole('status').filter({ hasText: '현재 편집 프롬프트를 복사했습니다.' }).waitFor();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    assert(copied.replace(/\r\n/g, '\n') === edited, '현재 편집 프롬프트 복사');
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'TXT 다운로드' }).click();
    const download = await downloadPromise;
    assert(download.suggestedFilename() === 'llm-prompt.txt', 'TXT 파일명');
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    assert(Buffer.concat(chunks).toString('utf8') === edited, 'UTF-8 다운로드 내용');
    teacherError = { status: 429, error: { code: 'RATE_LIMITED', message: 'OpenAI Teacher 사용 한도' } };
    await page.getByRole('button', { name: 'Teacher에 수정 요청' }).click();
    await page.getByRole('alert').filter({ hasText: 'OpenAI Teacher' }).waitFor();
    assert(await page.getByLabel('현재 편집 프롬프트').inputValue() === edited, 'Teacher 오류 시 편집 유지');
    assert(await page.getByLabel('문제점과 수정 방향').inputValue() === '요청하지 않은 기능을 제거하세요.', 'Teacher 오류 시 피드백 유지');
    assert(calls.teacher.length === 2, '실패 Teacher 자동 재시도 없음');
    studentError = { status: 504, error: { code: 'UPSTREAM_TIMEOUT', message: 'Ollama Student 호출 시간이 초과되었습니다.' } };
    await page.getByRole('button', { name: '같은 Student로 재실행' }).click();
    await page.getByRole('alert').filter({ hasText: 'Ollama Student' }).waitFor();
    assert(await page.getByLabel('현재 편집 프롬프트').inputValue() === edited, 'Student 오류 시 편집 유지');
    assert((await page.getByRole('article', { name: '현재 결과', exact: true }).innerText()).includes(output), 'Student 오류 시 결과 유지');
    studentError = null;
    output = '두 번째 응답: 편집 프롬프트 재실행 결과';
    await page.getByRole('button', { name: '같은 Student로 재실행' }).click();
    await page.getByRole('article', { name: '재실행 결과', exact: true }).waitFor();
    assert(calls.student.at(-1).model === 'qwen2.5-coder:7b', '동일 Student 재실행');
    assert(calls.student.at(-1).prompt === edited.trim(), '편집 프롬프트 재실행');
    assert((await page.getByRole('article', { name: '직전 결과', exact: true }).innerText()).includes('첫 번째 응답'), '직전 결과 보존');
    assert((await page.getByRole('article', { name: '재실행 결과', exact: true }).innerText()).includes(output), '새 결과 표시');
    assert(calls.teacher.length === 2, '재실행 Teacher 미호출');
    await page.getByRole('button', { name: '개선 요청', exact: true }).click();
    await page.getByLabel('현재 편집 프롬프트').fill('x'.repeat(1000));
    for (const width of [320, 375, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const dimensions = await page.evaluate(() => ({ viewport: innerWidth, scroll: document.documentElement.scrollWidth }));
      assert(dimensions.scroll <= dimensions.viewport, `가로 오버플로 ${width}: ${JSON.stringify(dimensions)}`);
    }
    await page.getByRole('button', { name: '새 작업', exact: true }).click();
    available = false;
    await page.getByRole('button', { name: '모델 새로고침' }).click();
    await page.waitForFunction(() => ![...document.querySelectorAll('button')].find((el) => el.textContent === '모델 새로고침').disabled);
    await page.getByLabel('최초 프롬프트').fill('모델 없음');
    assert(await page.getByRole('button', { name: 'Student 실행', exact: true }).isDisabled(), '모델 미설치 실행 차단');
    modelError = { status: 503, error: { code: 'SERVICE_UNAVAILABLE', message: 'Ollama 연결 실패' } };
    await page.getByRole('button', { name: '모델 새로고침' }).click();
    await page.getByRole('alert').filter({ hasText: 'Ollama 모델 조회' }).waitFor();
    assert(await page.getByLabel('최초 프롬프트').inputValue() === '모델 없음', '연결 오류 시 입력 유지');
    assert(errors.length === 0, `브라우저 예외: ${errors.join(', ')}`);
    return { result: 'PASS', mode: '모든 API 모의 응답', studentRequests: calls.student.length, teacherRequests: calls.teacher.length, checks: ['세 모델 최초 실행/만족 Teacher 0회', '명시적 수정/중복 차단', '편집/복사/UTF-8 TXT', 'Teacher 429·Student 타임아웃 보존', '동일 Student 재실행/비교', '모델 미설치·연결 오류', '320/375/768/1440px 가로 오버플로 없음'] };
  } finally {
    await page.unroute(`${origin}/api/**`, handler);
    page.off('pageerror', onPageError);
  }
}
