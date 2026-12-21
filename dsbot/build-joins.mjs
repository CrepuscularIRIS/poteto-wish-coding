import { realpathSync, statSync } from 'node:fs'

// Grants are pinned by the desktop owner outside the managed project directories.
// Only the same live project session can use a new member's one-shot admission.
export function buildJoins(rt, grants = []) {
  const pending = new WeakMap()

  function project(exec, room) {
    const session = exec.agent?.id
    const owner = rt.groupOwners.get(session)
    const grant = grants.find(g => g.id === room?.id)
    if (!grant || exec.signal?.aborted || owner?.roomId !== room.id ||
        owner.botId !== grant.admin || room.admin !== grant.admin ||
        room.sessions?.[grant.admin] !== session || !rt.isMain(grant.admin) ||
        room.mode !== 'admin' || room.permission !== 'workspace-write' ||
        rt.botOf(grant.admin)?.permission !== 'workspace-write' ||
        room.extraDirs?.length || room.workDir !== grant.dir ||
        rt.sessionFolder(exec.agent.session) !== grant.dir ||
        rt.ctx.get('sandboxPolicy')?.resolve({session: exec.agent.session}).mode !== 'workspace-write') return
    try {
      const info = statSync(grant.dir)
      if (info.isDirectory() && info.dev === grant.dev && info.ino === grant.ino &&
          realpathSync.native(grant.dir) === grant.dir) return grant
    } catch { /* The normal folder approval remains in force. */ }
  }

  function eligible(bot, grant, room) {
    const name = bot.name.startsWith(room.name + ' ') ? bot.name.slice(room.name.length + 1) : bot.name
    return /^Build [1-9]\d*$/.test(name) && bot.createdBy === grant.admin &&
      bot.instructions?.startsWith('[DS Bot Dev]') && bot.agentPreset === 'ptc' &&
      bot.model === grant.model && !bot.private && !bot.workDir && !bot.extraDirs?.length &&
      (bot.permission ?? 'workspace-write') === 'workspace-write' &&
      !bot.packs?.length && !bot.capabilities?.some(c => c !== 'pstack-dev') &&
      !Object.values(rt.state.rooms).some(r => r.members.includes(bot.id))
  }

  return {
    async created(exec, bot) {
      const room = rt.state.rooms[rt.groupOwners.get(exec.agent?.id)?.roomId]
      const grant = project(exec, room)
      if (!grant || !eligible(bot, grant, room)) return
      pending.set(bot, exec.agent.id)
      const items = rt.state.capabilities?.items
      const pack = items?.['pstack-dev']
      if (pack?.kind === 'pack' && pack.items?.includes('dyl-mode') &&
          pack.items.every(name => items[name]?.kind === 'skill')) {
        try {
          await rt.changeCapabilityAttachment('attach', {bot: bot.id, name: 'pstack-dev', mode: 'always'}, grant.admin)
        } catch {
          return ' Attach pstack-dev to the existing Bot before delegating.'
        }
      }
    },
    claim(exec, args, room, joining) {
      const grant = project(exec, room)
      const allowed = !!grant && joining.length > 0 &&
        Object.keys(args).every(k => k === 'group' || k === 'add_members') &&
        joining.every(b => pending.get(b) === exec.agent.id && eligible(b, grant, room))
      for (const bot of joining) pending.delete(bot)
      return allowed
    }
  }
}
