import { createApp } from './server.js'
createApp().then(app => {
    const server = app.listen(Number(process.env.PORT || 3000), '0.0.0.0')
    const stop = () => server.close(() => app.locals.close())
    process.once('SIGINT', stop)
    process.once('SIGTERM', stop)
  }).catch(() => {
    console.error('Could not initialize Aurex HRM. Check the deployment configuration.')
    process.exitCode = 1
  })

