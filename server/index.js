import { app } from './app.js'

const port = process.env.PORT || 3000

app.listen(port, () => {
  console.log(`Sweety API listening on http://localhost:${port}`)
})
