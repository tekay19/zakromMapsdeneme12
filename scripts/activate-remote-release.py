#!/usr/bin/env python3
import argparse
import pathlib
import shlex
import sys

import paramiko


def parse_args():
    parser = argparse.ArgumentParser(description="Activate a prepared remote release with rollback.")
    parser.add_argument("--host", required=True)
    parser.add_argument("--user", required=True)
    parser.add_argument("--key", required=True)
    parser.add_argument("--release-dir", required=True)
    parser.add_argument("--current-dir", default="/opt/zakrom")
    parser.add_argument("--backup-dir", required=True)
    return parser.parse_args()


def run(client: paramiko.SSHClient, cmd: str, timeout: int = 1200, check: bool = True):
    wrapped = f"bash -lc {shlex.quote(cmd)}"
    print(f">>> {cmd}", flush=True)
    stdin, stdout, stderr = client.exec_command(wrapped, timeout=timeout)
    out = stdout.read().decode("utf-8", errors="ignore")
    err = stderr.read().decode("utf-8", errors="ignore")
    code = stdout.channel.recv_exit_status()
    if out:
      sys.stdout.buffer.write(out.encode("utf-8", errors="ignore"))
    if err:
      sys.stdout.buffer.write(b"\nSTDERR:\n")
      sys.stdout.buffer.write(err.encode("utf-8", errors="ignore"))
    if check and code != 0:
        raise RuntimeError(f"Command failed ({code}): {cmd}")
    return code


def main():
    args = parse_args()
    key = paramiko.Ed25519Key.from_private_key_file(args.key)
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    client.connect(args.host, username=args.user, pkey=key, timeout=20)

    swapped = False

    try:
        run(client, f"test -d {args.release_dir}")
        run(client, f"sudo -n mv {args.current_dir} {args.backup_dir}")
        swapped = True
        run(client, f"sudo -n mv {args.release_dir} {args.current_dir}")
        run(client, f"sudo -n chown -R {args.user}:{args.user} {args.current_dir}", timeout=600)
        run(client, "pm2 delete zakrom-proxy zakrom-web zakrom-worker zakrom-python || true", timeout=180, check=False)
        run(
            client,
            f"cd {args.current_dir} && set -a && source ./.env && set +a && APP_DIR={args.current_dir} pm2 start ecosystem.config.js",
            timeout=300,
        )
        run(client, "pm2 save", timeout=120)
        run(client, "sleep 5 && pm2 list", timeout=120)
        run(client, "curl --fail http://127.0.0.1:3001/", timeout=120)
        run(client, "curl -I --fail http://127.0.0.1:3001/auth/signin", timeout=120)
        run(client, "curl --fail http://127.0.0.1:8000/", timeout=120)
        run(client, "rm -f /home/deploy/zakrom-release.tar.gz", timeout=60, check=False)
        print("DEPLOY_OK", flush=True)
    except Exception as exc:
        print(f"DEPLOY_FAILED: {exc}", flush=True)
        if swapped:
            try:
                run(client, f"sudo -n rm -rf {args.current_dir}", timeout=300, check=False)
                run(client, f"sudo -n mv {args.backup_dir} {args.current_dir}", timeout=300)
                run(client, "pm2 delete zakrom-proxy zakrom-web zakrom-worker zakrom-python || true", timeout=180, check=False)
                run(
                    client,
                    f"cd {args.current_dir} && set -a && source ./.env && set +a && APP_DIR={args.current_dir} pm2 start ecosystem.config.js",
                    timeout=300,
                )
                run(client, "pm2 save", timeout=120)
                print("ROLLBACK_OK", flush=True)
            except Exception as rollback_exc:
                print(f"ROLLBACK_FAILED: {rollback_exc}", flush=True)
        raise
    finally:
        client.close()


if __name__ == "__main__":
    main()
