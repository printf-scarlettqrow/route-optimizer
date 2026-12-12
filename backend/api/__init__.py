from . import backups, catalog, frontend, routes, system, workbooks


def register_blueprints(app):
    for module in (system, routes, catalog, workbooks, backups):
        app.register_blueprint(module.blueprint)
    if app.config["FRONTEND_DIST"]:
        app.register_blueprint(frontend.blueprint)
