#!/usr/bin/env python3
"""
Helper script to run Daphne ASGI server for Django Channels.
This is needed because WebSockets require an ASGI server, not WSGI.
"""
import os
import sys

if __name__ == '__main__':
    os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'server.settings')
    
    # Import daphne's command line interface
    from daphne.cli import CommandLineInterface
    
    # Run daphne with the ASGI application
    sys.argv = [
        'daphne',
        '-b', '127.0.0.1',
        '-p', '8765',
        'server.asgi:application',
    ]
    
    CommandLineInterface().run(sys.argv[1:])

