pidfile {{PID_FILE}}
log {{LOG_FILE}} D
flush

auth none
allow *
proxy -n -a -p{{PORT}} -i{{LISTEN_HOST}}
