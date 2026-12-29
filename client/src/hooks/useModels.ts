import { useRef, useState } from 'react';
import { getModels, type ModelId, type StudentModel } from '../api';

export function useModels() {
  const [models, setModels] = useState<StudentModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [model, setModel] = useState<ModelId>('');
  const [failed, setFailed] = useState(false);
  const inFlight = useRef(false);

  function selectFirst(list = models) {
    setModel(list.find(item => item.available)?.id ?? '');
  }
  // 세션 모델 고정 시 선택 유지. 중복 조회는 null 반환.
  async function refresh(locked: boolean) {
    if (inFlight.current) return null;
    inFlight.current = true;
    setLoading(true);
    try {
      const { models: list } = await getModels();
      setModels(list);
      setFailed(false);
      if (!locked && !list.some(item => item.id === model && item.available)) selectFirst(list);
      return list;
    } catch (cause) {
      setModels([]);
      setFailed(true);
      if (!locked) setModel('');
      throw cause;
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }
  return { models, model, setModel, loading, failed, refresh, selectFirst, inFlight };
}
