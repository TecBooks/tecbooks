import workerApi from '@/utils/worker.util'
import { applyDerivedBase } from '@/sims/project-feasibility/model/applyDerivedBase'
import feasibilityProjectCurrencyChange from '@/sims/project-feasibility/utils/feasibilityProjectCurrencyChange';
import convertCurrency from '@/sims/project-feasibility/utils/currencyExchange';

/** `roomAccess` ({ code, token }): a game-room player, read through the room. */
export default async function getFeasibilityModel(gameId, currencyIn, currencyOut, roomAccess) {
  const { data } = roomAccess
    ? await workerApi.get(`/api/games/rooms/${encodeURIComponent(roomAccess.code)}/model`, {
        headers: { 'X-Game-Session': roomAccess.token },
      })
    : await workerApi.get(`/api/feasibility/${gameId}`)
  if(currencyIn === currencyOut) {
    return applyDerivedBase(data);
  } else {
    const rate = await convertCurrency(currencyIn, currencyOut);
    const dataCurrencyFixed = feasibilityProjectCurrencyChange(data, rate);
    return applyDerivedBase(dataCurrencyFixed);
  }
}
