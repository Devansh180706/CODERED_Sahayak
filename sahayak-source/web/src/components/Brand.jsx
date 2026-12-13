import wordmark from '../assets/wordmark.png'
import bot from '../assets/bot.png'

export const Wordmark = ({ height = 30 }) => <img src={wordmark} alt="Sahayak" style={{ height }} className="wordmark" />
export const Bot = ({ className = '' }) => <img src={bot} alt="" className={className} />
